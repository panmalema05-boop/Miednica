// Opt-in public invalidations only. No credentials or private snapshots.
(function(global){
 "use strict";
 const topics=new Set(["radio","chat","header-announcements","boss-week","discord-events"]);
 function createClient({onInvalidate=()=>{},onAvailability=()=>{},onTelemetryLease=()=>{}}={}){
  const direct=()=>global.OSRS_REALTIME.createClient({onInvalidate,onAvailability,onTelemetryLease});
  if(!global.navigator?.locks||!global.BroadcastChannel)return direct();
  let active=false,available=false,channel=null,leader=null,release=null,controller=null,timer=null,lastSeen=0,fallback=null;
  function report(v){if(v!==available){available=v;try{onAvailability(v);}catch{}}}
  function invalidate(topic){if(topics.has(topic)){try{onInvalidate(topic);}catch{}}}
  function telemetry(m){if(global.OSRS_REALTIME.validTelemetryLease?.(m)){try{onTelemetryLease(m);}catch{}}}
  function send(m){try{channel?.postMessage(m);}catch{}}
  function startFallback(){if(!active||fallback)return;fallback=global.OSRS_REALTIME.createClient({onInvalidate:invalidate,onAvailability:report,onTelemetryLease:telemetry});fallback.start();}
  function start(){
   if(active)return;active=true;
   const run=new AbortController();controller=run;
   try{channel=new global.BroadcastChannel("mennica-realtime-v1");}catch{startFallback();return;}
   channel.onmessage=({data:m})=>{
    if(!active||controller!==run||!m||leader)return;
    if(m.type==="status"&&typeof m.available==="boolean"){lastSeen=Date.now();const recovered=m.available&&!available;report(m.available);if(recovered)for(const topic of topics)invalidate(topic);}
    if(m.type==="invalidate"&&topics.has(m.topic))invalidate(m.topic);
    if(m.type==="telemetry-lease"&&available)telemetry(m);
   };
   timer=global.setInterval(()=>{
    if(leader)send({type:"status",available:leader.isAvailable()});
    else if(Date.now()-lastSeen>15000)report(false);
   },5000);
   const recover=()=>{if(controller===run&&active){if(timer!==null){global.clearInterval(timer);timer=null;}channel?.close();channel=null;report(false);startFallback();}};
   try{global.navigator.locks.request("mennica-realtime-v1",{signal:run.signal},async()=>{
    if(!active||controller!==run)return;
    await new Promise(resolve=>{
     release=resolve;
     leader=global.OSRS_REALTIME.createClient({
      onAvailability(v){report(v);send({type:"status",available:v});},
      onInvalidate(topic){invalidate(topic);send({type:"invalidate",topic});},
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
  return {start,stop,isAvailable:()=>available};
 }
 global.OSRS_REALTIME_SHARED=Object.freeze({createClient});
})(window);
