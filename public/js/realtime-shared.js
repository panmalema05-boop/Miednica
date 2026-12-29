// Opt-in public invalidations only. No credentials or private snapshots.
(function(global){
 "use strict";
 const topics=new Set(["radio","chat","header-announcements","boss-week","discord-events"]);
 function createClient({onInvalidate=()=>{},onAvailability=()=>{},onTelemetryLease=()=>{}}={}){
  const direct=()=>global.OSRS_REALTIME.createClient({onInvalidate,onAvailability,onTelemetryLease});
  if(!global.navigator?.locks||!global.BroadcastChannel)return direct();
  let active=false,available=false,channel=null,leader=null,release=null,controller=null,timer=null,lastSeen=0,fallback=null,alarmSupported=false;
  function report(v){if(!v)alarmSupported=false;if(v!==available){available=v;try{onAvailability(v);}catch{}}}
  function invalidate(topic,mutationId){if(topics.has(topic)){try{onInvalidate(topic,topic==='radio'&&typeof mutationId==='string'&&/^[a-f0-9]{32}$/.test(mutationId)?mutationId:undefined);}catch{}}}
  function telemetry(m){if(global.OSRS_REALTIME.validTelemetryLease?.(m)){try{onTelemetryLease(m);}catch{}}}
  function send(m){try{channel?.postMessage(m);}catch{}}
  function startFallback(){if(!active||fallback)return;fallback=global.OSRS_REALTIME.createClient({onInvalidate:invalidate,onAvailability:report,onTelemetryLease:telemetry});fallback.start();}
  function start(){
   if(active)return;active=true;
   const run=new AbortController();controller=run;
   try{channel=new global.BroadcastChannel("mennica-realtime-v1");}catch{startFallback();return;}
   channel.onmessage=({data:m})=>{
    if(!active||controller!==run||!m||leader)return;
    if(m.type==="status"&&typeof m.available==="boolean"){lastSeen=Date.now();alarmSupported=m.available&&m.alarmSupported===true;const recovered=m.available&&!available;report(m.available);if(recovered)for(const topic of topics)invalidate(topic);}
    if(m.type==="invalidate"&&topics.has(m.topic))invalidate(m.topic,m.mutationId);
    if(m.type==="telemetry-lease"&&available)telemetry(m);
   };
   timer=global.setInterval(()=>{
    if(leader)send({type:"status",available:leader.isAvailable(),alarmSupported:leader.isPresenceAlarmSupported?.()===true});
    else if(Date.now()-lastSeen>15000)report(false);
   },5000);
   const recover=()=>{if(controller===run&&active){if(timer!==null){global.clearInterval(timer);timer=null;}channel?.close();channel=null;report(false);startFallback();}};
   try{global.navigator.locks.request("mennica-realtime-v1",{signal:run.signal},async()=>{
    if(!active||controller!==run)return;
    await new Promise(resolve=>{
     release=resolve;
     leader=global.OSRS_REALTIME.createClient({
      onAvailability(v){report(v);send({type:"status",available:v});},
      onInvalidate(topic,mutationId){invalidate(topic,mutationId);send({type:"invalidate",topic,...(topic==='radio'&&typeof mutationId==='string'&&/^[a-f0-9]{32}$/.test(mutationId)?{mutationId}:{})});},
      onTelemetryLease(m){if(global.OSRS_REALTIME.validTelemetryLease?.(m)){telemetry(m);send(m);}}
     });
     leader.start();
    });
   }).catch(recover);}catch{recover();}
  }
  function stop(){
   active=false;controller?.abort();controller=null;
   if(timer!==null){global.clearInterval(timer);timer=null;}
   fallback?.stop();fallback=null;
   leader?.stop();leader=null;release?.();release=null;
   channel?.close();channel=null;report(false);
  }
  return {start,stop,isAvailable:()=>available,isPresenceAlarmSupported:()=>available&&(leader?leader.isPresenceAlarmSupported?.()===true:fallback?fallback.isPresenceAlarmSupported?.()===true:alarmSupported&&Date.now()-lastSeen<=15000)};
 }
 global.OSRS_REALTIME_SHARED=Object.freeze({createClient});
})(window);

// A5/A8b: explicitly allowed public reads only. A short in-memory reply window handles
// overlapping automatic fetches; no durable cache, cookies, or private data.
(function(global){
 "use strict";
 const endpoints=Object.freeze({calendar:"/api/discord/calendar",board:"/api/discord/events?limit=50",...(global.OSRS_A8_REQUEST_REDUCTION_ENABLED===true?{announcements:"/api/header-announcements",boss:"/api/boss-week"}:{})});
 const maxAge=10000, waitMs=2000;
 const readers=new Map();
 function valid(kind,payload){
  if(kind==="announcements")return !!payload?.announcements&&["left","dragon","rune"].every(key=>typeof payload.announcements[key]==="string"&&payload.announcements[key].length<=300);
  if(kind==="boss"){
   if(payload?.round===null)return true;
   const r=payload?.round;
   return !!r&&typeof r.id==="string"&&typeof r.title==="string"&&["active","paused","planned","ended"].includes(r.phase)&&Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.goals&&typeof r.goals==="object"&&!Array.isArray(r.goals)&&Object.values(r.goals).every(v=>Number.isSafeInteger(v)&&v>0)&&Array.isArray(r.scores)&&r.scores.every(v=>v&&typeof v.boss==="string"&&typeof v.player==="string"&&Number.isSafeInteger(v.kc)&&v.kc>0)&&Array.isArray(r.recent)&&r.recent.every(v=>v&&typeof v.boss==="string"&&typeof v.player==="string"&&Number.isFinite(v.ts)&&Math.abs(v.ts)<=8640000000000000);
  }
  if(!payload||!Array.isArray(payload.events)||!payload.events.every(e=>e&&typeof e==="object"&&!Array.isArray(e)))return false;
  // Calendar link targets are generated by the public endpoint. Do not trust
  // a malformed channel message as a navigation URL.
  if(kind==="calendar")return payload.events.every(e=>typeof e.url==="string"&&/^https:\/\/discord\.com\/events\/\d{17,20}\/\d{17,20}$/.test(e.url));
  return payload.events.length<=50;
 }
 // Batch only concurrent network misses; keep per-resource schedules and locks.
 const batch=new Map();
 let batchTimer=null,snapshotUnavailable=false;
 function fetchOptions(){
  return {method:"GET",cache:"no-store",credentials:"omit",headers:{Accept:"application/json"},...(global.AbortSignal?.timeout?{signal:global.AbortSignal.timeout(10000)}:{})};
 }
 function queueNetwork(kind,direct){
  if(snapshotUnavailable)return direct();
  return new Promise((resolve,reject)=>{
   batch.set(kind,{resolve,reject,direct});
   if(batchTimer===null)batchTimer=global.setTimeout(flushBatch,25);
  });
 }
 async function flushBatch(){
  batchTimer=null;
  const entries=[...batch];batch.clear();
  const fallback=entry=>Promise.resolve().then(entry.direct).then(entry.resolve,entry.reject);
  if(entries.length<2||snapshotUnavailable){for(const [,entry] of entries)fallback(entry);return;}
  let resources=null;
  try{
   const response=await global.fetch("/api/public/snapshot?include="+entries.map(([kind])=>kind).sort().join(","),fetchOptions());
   if(response.status===404||response.status===405)snapshotUnavailable=true;
   if(response.ok){
    if(!response.headers.get("content-type")?.includes("application/json"))snapshotUnavailable=true;
    else {
     const body=await response.json();
     if(body?.version===1&&body.resources&&typeof body.resources==="object")resources=body.resources;
     else snapshotUnavailable=true;
    }
   }
  }catch{/* Independent legacy requests remain available. */}
  for(const [kind,entry] of entries){
   const part=resources?.[kind];
   if(part?.ok===true&&valid(kind,part.data))entry.resolve(part.data);
   else fallback(entry);
  }
 }
 function createReader(kind){
  if(!Object.hasOwn(endpoints,kind))throw Error("Unsupported public resource");
  if(readers.has(kind))return readers.get(kind);
  let channel=null,recent=null,pendingRead=null;
  const waiters=new Set();
  const send=m=>{try{channel?.postMessage(m);return !!channel;}catch{return false;}};
  const fresh=m=>m&&Number.isFinite(m.at)&&Date.now()>=m.at&&Date.now()-m.at<=maxAge&&valid(kind,m.payload);
  if(global.navigator?.locks&&global.BroadcastChannel){
   try{
    channel=new global.BroadcastChannel("mennica-public-discord-a5-"+kind);
    channel.onmessage=({data:m})=>{
     if(!m||typeof m!=="object")return;
     if(m.type==="request"&&fresh(recent))send(recent);
     if(m.type==="snapshot"&&fresh(m))for(const finish of [...waiters])finish(m.payload);
    };
   }catch{channel=null;}
  }
  async function direct(){
   const response=await global.fetch(endpoints[kind],fetchOptions());
   if(!response.ok)throw Error("HTTP "+response.status);
   return response.json();
  }
  async function network(manual=false){
   const payload=await (manual?direct():queueNetwork(kind,direct));
   if((kind==="announcements"||kind==="boss")?!valid(kind,payload):!payload||!Array.isArray(payload.events))throw Error("Invalid public response");
   if(valid(kind,payload)){
    recent={type:"snapshot",at:Date.now(),payload};
    send(recent);
   }
   return payload;
  }
  function waitForPeer(){
   return new Promise(resolve=>{
    let timer;
    const finish=value=>{waiters.delete(finish);global.clearTimeout(timer);resolve(value);};
    waiters.add(finish);
    timer=global.setTimeout(()=>finish(null),waitMs);
    if(!send({type:"request"}))finish(null);
   });
  }
  async function performRead({manual=false}={}){
   if(manual||!channel)return network(manual);
   let entered=false;
   try{
    return await global.navigator.locks.request("mennica-public-discord-a5-"+kind,{ifAvailable:true},async lock=>{
     entered=true;
     if(lock)return network();
     const peer=await waitForPeer();
     return peer===null?network():peer;
    });
   }catch(error){if(entered)throw error;return network();}
  }
  function read({manual=false}={}){
   if(manual)return performRead({manual:true});
   if(pendingRead)return pendingRead;
   const request=performRead();pendingRead=request;
   const clear=()=>{if(pendingRead===request)pendingRead=null;};
   request.then(clear,clear);return request;
  }
  const reader=Object.freeze({read});readers.set(kind,reader);return reader;
 }
 function due(lastSuccessfulAt,interval,now=Date.now()){
  return lastSuccessfulAt===null||now<lastSuccessfulAt||now-lastSuccessfulAt>=interval;
 }
 global.OSRS_PUBLIC_DISCORD=Object.freeze({createReader,due});
})(window);
