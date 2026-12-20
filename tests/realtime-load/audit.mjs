// Real HTTP and socket transport; actual shipped scheduler/client; virtual browsers (not full DOM/YouTube).
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import vm from 'node:vm';
import WebSocket from 'ws';
const size=Number(process.argv[2]);
assert.ok([1,10,25,50,100].includes(size));
const base='http://127.0.0.1:8802', windowMs=65000;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let phase='setup',offline=false,inFlight=0,guarded=false,snapshotExact=true;
const records=[],transport=[],sockets=new Set(),heartbeatTimers=[];
const unavailable=createServer((req,res)=>{res.writeHead(503,{'Retry-After':'5'});res.end('isolated transport outage');});
unavailable.on('upgrade',(req,socket)=>socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'));
await new Promise((resolve,reject)=>{unavailable.once('error',reject);unavailable.listen(8803,'127.0.0.1',resolve);});
class NativeSocket extends WebSocket{
 constructor(url){
  assert.equal(new URL(url).origin,'ws://127.0.0.1:8802');
  const attemptPhase=phase,blocked=offline;
  super(blocked?'ws://127.0.0.1:8803/api/realtime':url,{origin:base,handshakeTimeout:5000});
  sockets.add(this);transport.push({phase:attemptPhase,event:'attempt',blocked});
  this.on('open',()=>transport.push({phase:attemptPhase,event:'open',blocked}));
  this.on('error',()=>transport.push({phase:attemptPhase,event:'error',blocked}));
  this.on('close',()=>sockets.delete(this));
 }
}
const window={location:{href:base+'/'},WebSocket:NativeSocket,setTimeout,clearTimeout};
for(const name of ['realtime-client','realtime-polling'])vm.runInNewContext(readFileSync('public/js/'+name+'.js','utf8'),{window,URL});
const clients=Array.from({length:size},(_,i)=>({id:'load-client-'+String(i+1).padStart(4,'0'),latest:null,radio:null,chat:null,socket:null,available:false,received:0,lastSnapshotAt:0,leaseHints:[]}));
async function request(path,body,kind,client,extraHeaders={}){
 const started=performance.now(),recordPhase=phase;
 inFlight++;
 let status=0;
 try{
  const response=await fetch(base+path,{signal:AbortSignal.timeout(10000),headers:{'X-Local-Guarded':String(guarded),'X-Local-Snapshot-Exact':String(snapshotExact),...extraHeaders,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
  status=response.status;
  const data=await response.json();
  assert.equal(status,200,path);
  if(kind==='radio'){assert.equal(data.listenerCount,size,'listener count');client.latest=data.state?.video_id??null;client.lastSnapshotAt=Date.now();}
  if(kind==='chat')assert.ok(Array.isArray(data));
  if(kind==='heartbeat'){assert.equal(data.success,true);assert.equal(data.count,size);}
  const d1=Object.fromEntries([['read','Reads'],['written','Writes'],['statements','SQL'],['guardMaintenanceWrites','Guard-Writes']].map(([key,header])=>{const value=response.headers.get('X-Local-D1-'+header);assert.notEqual(value,null,'Missing D1 header');const n=Number(value);assert.ok(Number.isFinite(n)&&n>=0);return [key,n];}));
  return {data,d1};
 }catch(error){records.push({phase:recordPhase,kind,status,latencyMs:performance.now()-started,ok:false,error:String(error.message)});throw error;}
 finally{inFlight--;}
}
async function tracked(path,body,kind,client){
 const start=performance.now(),recordPhase=phase;
 const {data,d1}=await request(path,body,kind,client);
 records.push({phase:recordPhase,kind,status:200,latencyMs:performance.now()-start,startedMs:start,ok:true,client:client?.id,d1});
 return data;
}
async function until(predicate,label,timeout=30000){
 const deadline=Date.now()+timeout;
 while(!predicate()&&Date.now()<deadline)await sleep(50);
 assert.ok(predicate(),label);
}
function start(c,useSocket,spread=false){
 c.radio=window.OSRS_REALTIME_POLLING.create({refresh:()=>tracked('/api/radio?clientId='+c.id,undefined,'radio',c),fallbackMs:3000,healthyMs:15000,healthySpreadMs:spread?2000:0});
 c.chat=window.OSRS_REALTIME_POLLING.create({refresh:()=>tracked('/api/chat',undefined,'chat',c),fallbackMs:10000,healthyMs:60000,healthySpreadMs:spread?6000:0});
 c.radio.start();c.chat.start();
 if(useSocket){
  c.socket=window.OSRS_REALTIME.createClient({
   onAvailability(v){c.available=v;c.radio.setAvailable(v);c.chat.setAvailable(v);},
   onTelemetryLease(m){c.leaseHints.push(m);},
   onInvalidate(topic){if(topic==='radio'){c.received++;c.radio.invalidate();}if(topic==='chat')c.chat.invalidate();}
  });
  c.socket.start();
 }
}
function stop(c){c.radio?.stop();c.chat?.stop();c.socket?.stop();c.socket=null;}
function heartbeat(c){
 let running=false;
 const run=async()=>{if(running)return;running=true;try{await tracked('/api/radio/listeners',{clientId:c.id,enabled:true},'heartbeat',c);}catch{}finally{running=false;}};
 heartbeatTimers.push(setInterval(run,15000));
}
const count=(p,k)=>records.filter(r=>r.phase===p&&r.kind===k&&r.ok).length;
function percentile(values,p){const a=[...values].sort((a,b)=>a-b);return a.length?Math.round(a[Math.min(a.length-1,Math.ceil(a.length*p)-1)]*10)/10:null;}
function stats(p,elapsedMs){
 const rows=records.filter(r=>r.phase===p);
 const counts=Object.fromEntries(['radio','chat','heartbeat'].map(k=>[k,count(p,k)]));
 const d1={};for(const kind of ['radio','chat','heartbeat','mutation','control']){d1[kind]=rows.filter(r=>r.ok&&r.kind===kind).reduce((a,r)=>({read:a.read+r.d1.read,written:a.written+r.d1.written,statements:a.statements+r.d1.statements}),{read:0,written:0,statements:0});}
 const d1Total=Object.values(d1).reduce((a,r)=>({read:a.read+r.read,written:a.written+r.written,statements:a.statements+r.statements}),{read:0,written:0,statements:0});
 const latencyByKind=Object.fromEntries(['radio','chat','heartbeat'].map(k=>{const values=rows.filter(r=>r.ok&&r.kind===k).map(r=>r.latencyMs);return [k,{p50Ms:percentile(values,0.50),p95Ms:percentile(values,0.95)}];}));
 const buckets=new Map();for(const r of rows.filter(r=>r.ok&&Number.isFinite(r.startedMs))){const bucket=Math.floor(r.startedMs/100);buckets.set(bucket,(buckets.get(bucket)||0)+1);}
 const peak100ms=Math.max(0,...buckets.values());
 return {elapsedMs,counts,d1,d1Total,latencyByKind,peak100ms,totalHttp:Object.values(counts).reduce((a,b)=>a+b,0),errors:rows.filter(r=>!r.ok).length,p50Ms:percentile(rows.filter(r=>r.ok).map(r=>r.latencyMs),0.50),p95Ms:percentile(rows.filter(r=>r.ok).map(r=>r.latencyMs),0.95)};
}
async function measure(name){
 phase=name;const started=performance.now();await sleep(windowMs);
 const elapsedMs=Math.round(performance.now()-started);phase=name+'-drain';
 await until(()=>inFlight===0,'HTTP requests drained',15000);
 return stats(name,elapsedMs);
}
try{
 assert.equal((await fetch(base+'/__local-meter-setup',{method:'POST'})).status,200);
 // Keep equal active listener populations throughout; startup is outside measured windows.
 await Promise.all(clients.map(c=>tracked('/api/radio/listeners',{clientId:c.id,enabled:true},'heartbeat',c)));
 for(const c of clients){heartbeat(c);start(c,false);await sleep(8);}
 await until(()=>clients.every(c=>c.latest==='abcdefghijk'),'baseline snapshots');
 await sleep(2000);
 const before=await measure('before');
 for(const c of clients)stop(c);
 await until(()=>inFlight===0,'baseline stopped');
 phase='connect';
 assert.equal((await fetch(base+'/__local-meter-enable',{method:'POST'})).status,200);guarded=true;
 for(const c of clients){start(c,true);await sleep(8);}
 await until(()=>clients.every(c=>c.available),'all native sockets open',30000);
 await sleep(2000);
 const after=await measure('after');
 // Same healthy flags and DB, restart only the schedulers/socket transport.
 // Heartbeats keep their original cadence. Compare both healthy windows.
 phase='spread-connect';for(const c of clients)stop(c);
 await until(()=>inFlight===0,'healthy schedulers drained');
 for(const c of clients){start(c,true,true);await sleep(8);}
 await until(()=>clients.every(c=>c.available),'all spread sockets open',30000);
 await sleep(2000);
 const spread=await measure('spread');
 assert.equal(spread.errors,0);assert.ok(spread.counts.radio<=size*6,'spread radio polling too frequent');
 assert.ok(spread.totalHttp<before.totalHttp*0.65,'spread HTTP reduction below 35%');
 const pollSpreadComparison={size,before:after,after:spread};
 console.log('NATIVE_POLL_SPREAD_AUDIT '+JSON.stringify(pollSpreadComparison));
 // Same guarded database, same listener count, one request per variant. No
 // scheduler interference in the per-request metadata. Flag-off is rollback.
 phase='snapshot-comparison';
 snapshotExact=false;
 const priorSnapshot=await request('/api/radio?clientId='+clients[0].id,undefined,'radio',clients[0]);
 snapshotExact=true;
 const exactSnapshot=await request('/api/radio?clientId='+clients[0].id,undefined,'radio',clients[0]);
 const snapshotComparison={before:priorSnapshot.d1,after:exactSnapshot.d1};
 const {serverNow:oldTime,...oldSnapshot}=priorSnapshot.data;
 const {serverNow:newTime,...newSnapshot}=exactSnapshot.data;
 assert.deepEqual(newSnapshot,oldSnapshot);
 console.log('EXACT_SNAPSHOT_AUDIT '+JSON.stringify({size,...snapshotComparison}));
 assert.ok(before.counts.radio>=size*15,'baseline polling too sparse');
 assert.ok(after.counts.radio<=size*6,'healthy polling too frequent');
 assert.ok(after.totalHttp<before.totalHttp*0.65,'HTTP reduction below 35%');
 assert.equal(before.errors+after.errors,0);
 // Cut actual sockets; reconnect attempts hit a controlled loopback HTTP 503.
 phase='outage';offline=true;const outageStart=Date.now();
 for(const ws of [...sockets])ws.terminate();
 await until(()=>clients.every(c=>!c.available),'all clients detect disconnect');
 const changed=await tracked('/api/radio/advance',{videoId:'abcdefghijk',startedAt:123},'mutation');
 assert.deepEqual(changed,{success:true});
 await until(()=>clients.every(c=>c.latest==='lmnopqrstuv'),'all clients reconcile through HTTP fallback',20000);
 await sleep(6500);
 assert.ok(clients.every(c=>records.filter(r=>r.phase==='outage'&&r.kind==='radio'&&r.client===c.id&&r.ok).length>=2),'fallback polling did not resume for every client');
 const outageMs=Date.now()-outageStart,outage=stats('outage',outageMs);
 assert.equal(outage.errors,0);assert.ok(transport.some(r=>r.phase==='outage'&&r.event==='error'&&r.blocked));
 phase='recover';offline=false;const recoveryStart=Date.now();
 await until(()=>clients.every(c=>c.available),'all clients reconnect',40000);
 const reconnectMs=Date.now()-recoveryStart;
 const current=await tracked('/api/radio?clientId='+clients[0].id,undefined,'control');
 assert.equal(current.state.video_id,'lmnopqrstuv');
 const prior=clients.map(c=>c.received),advanceStart=Date.now();
 assert.deepEqual(await tracked('/api/radio/advance',{videoId:current.state.video_id,startedAt:current.state.started_at},'mutation'),{success:true});
 await until(()=>clients.every((c,i)=>c.received>prior[i]&&c.latest==='12345678901'),'all clients receive invalidation and correct new snapshot',20000);
 const fanoutMs=Date.now()-advanceStart;
 phase='telemetry';
 const {data:track}=await request('/api/radio?clientId='+clients[0].id,undefined,'radio',clients[0]);
 const progress={videoId:track.state.video_id,startedAt:track.state.started_at,duration:300,currentTime:1,playing:true};
 async function telemetryBurst(lease){
  const results=await Promise.all(clients.map(c=>request('/api/radio/plugin/track-progress',progress,'telemetry',c,{'Origin':base,'X-Local-Telemetry-Lease':String(lease),'X-Local-Telemetry-WS':String(lease),'X-Radio-Telemetry-Reporter':c.id})));
  return {requests:results.length,owners:results.filter(r=>r.data.reporter===true).length,standbys:results.filter(r=>r.data.reporter===false).length,d1:results.reduce((a,r)=>({read:a.read+r.d1.read,written:a.written+r.d1.written,statements:a.statements+r.d1.statements}),{read:0,written:0,statements:0})};
 }
 const telemetryBefore=await telemetryBurst(false),telemetryAfter=await telemetryBurst(true);
 assert.equal(telemetryAfter.owners,1);assert.equal(telemetryAfter.standbys,size-1);
 assert.equal(telemetryAfter.d1.written,1);
 await until(()=>clients.every(c=>c.leaseHints.some(m=>m.videoId===progress.videoId&&m.startedAt===progress.startedAt)),'confirmed telemetry lease hint reaches every native socket',10000);
 assert.ok(clients.every(c=>c.leaseHints.length===1),'only one accepted sample broadcasts');
 assert.ok(clients.every(c=>Object.keys(c.leaseHints[0]).sort().join(',')==='expiresAt,startedAt,type,version,videoId'));
 const telemetryComparison={before:telemetryBefore,after:telemetryAfter,wsHintRecipients:clients.length};
 console.log('NATIVE_TELEMETRY_LEASE_AUDIT '+JSON.stringify({size,...telemetryComparison}));
 // Stop all schedulers without closing sockets, so the isolated comparison
 // contains exactly one request per client and no unrelated D1 work.
 for(const c of clients){c.radio.stop();c.chat.stop();}
 for(const timer of heartbeatTimers)clearInterval(timer);
 await until(()=>inFlight===0,'scheduler drained');
 phase='presence-public-comparison';
 const metrics=()=>fetch(base+'/__local-meter-do',{method:'POST'}).then(r=>r.json());
 const sum=(rows)=>rows.reduce((a,r)=>({read:a.read+r.read,written:a.written+r.written,statements:a.statements+r.statements,guardMaintenanceWrites:a.guardMaintenanceWrites+(r.guardMaintenanceWrites??0)}),{read:0,written:0,statements:0,guardMaintenanceWrites:0});
 const assertOnlyExpectedWrites=(d1,expected,label)=>{assert.ok(d1.guardMaintenanceWrites<=1,label+' repeated guard maintenance: '+JSON.stringify(d1));assert.equal(d1.written-d1.guardMaintenanceWrites,expected,label+' unexpected non-guard writes: '+JSON.stringify(d1));};
 await metrics();
 const httpPresence=await Promise.all(clients.map(c=>request('/api/radio/listeners',{clientId:c.id,enabled:true},'heartbeat',c)));
 const httpPresenceDO=await metrics();
 const fastHttp=await Promise.all(clients.map(c=>request('/api/radio/listeners',{clientId:c.id,enabled:true},'heartbeat',c,{'X-Local-Presence-Steady':'true'})));
 const fastHttpDO=await metrics();
 const wsPresence=await Promise.all(clients.map(c=>c.socket.refreshPresence(c.id)));
 assert.ok(wsPresence.every(r=>r?.success===true&&r.count===size),'all WS renewals acknowledge exact count');
 const wsPresenceDO=await metrics();
 const presenceComparison={before:{http:size,ws:0,d1:sum([...httpPresence.map(r=>r.d1),httpPresenceDO])},after:{http:0,ws:size,d1:wsPresenceDO}};
 assert.ok(wsPresenceDO.written>=size,'DO writes metered');
 console.log('NATIVE_WS_PRESENCE_AUDIT '+JSON.stringify({size,...presenceComparison}));
 const rollbackHttp=await Promise.all(clients.map(c=>request('/api/radio/listeners',{clientId:c.id,enabled:true},'heartbeat',c)));
 const rollbackDO=await metrics();
 const steadyComparison={before:presenceComparison.before.d1,http:sum([...fastHttp.map(r=>r.d1),fastHttpDO]),ws:wsPresenceDO,rollback:sum([...rollbackHttp.map(r=>r.d1),rollbackDO])};
 assert.equal(steadyComparison.before.statements,7*size);
 assert.equal(steadyComparison.http.statements,4*size);
 assert.equal(steadyComparison.ws.statements,4*size);
 assert.equal(steadyComparison.rollback.statements,7*size);
 for(const [name,d1] of Object.entries(steadyComparison))assertOnlyExpectedWrites(d1,size,'steady presence '+name);
 console.log('NATIVE_STEADY_PRESENCE_AUDIT '+JSON.stringify({size,...steadyComparison}));
 const publicBefore=await Promise.all(clients.map(c=>request('/api/radio?clientId='+c.id,undefined,'radio',c)));
 const beforeDO=await metrics();
 const publicAfter=await Promise.all(clients.map(c=>request('/api/radio?clientId='+c.id,undefined,'radio',c,{'X-Local-Public-Coalesce':'true'})));
 const afterDO=await metrics();
 for(let i=0;i<size;i++){const {serverNow:a,...first}=publicBefore[i].data,{serverNow:b,...second}=publicAfter[i].data;assert.deepEqual(second,first);}
 assert.ok(afterDO.statements>0,'coalesced public read reached DO');
 const publicComparison={before:{http:size,d1:sum([...publicBefore.map(r=>r.d1),beforeDO])},after:{http:size,d1:sum([...publicAfter.map(r=>r.d1),afterDO])},do:afterDO};
 console.log('NATIVE_PUBLIC_COALESCE_AUDIT '+JSON.stringify({size,...publicComparison}));
 // Same exact active population: steady snapshot path independently and with
 // public singleflight. Count all D1 work in HTTP and Durable Object.
 const steadyOnly=await Promise.all(clients.map(c=>request('/api/radio?clientId='+c.id,undefined,'radio',c,{'X-Local-Snapshot-Steady':'true'})));
 const steadyDO=await metrics();
 const combinedSnapshots=await Promise.all(clients.map(c=>request('/api/radio?clientId='+c.id,undefined,'radio',c,{'X-Local-Snapshot-Steady':'true','X-Local-Public-Coalesce':'true'})));
 const combinedDO=await metrics();
 const restoredSnapshots=await Promise.all(clients.map(c=>request('/api/radio?clientId='+c.id,undefined,'radio',c)));
 const restoredDO=await metrics();
 for(let i=0;i<size;i++){
  const {serverNow:baseTime,...baseline}=publicBefore[i].data;
  for(const sample of [steadyOnly[i],combinedSnapshots[i],restoredSnapshots[i]]){
   const {serverNow:sampleTime,...data}=sample.data;assert.deepEqual(data,baseline);
  }
 }
 const steadySnapshotComparison={before:publicComparison.before.d1,steady:sum([...steadyOnly.map(r=>r.d1),steadyDO]),combined:sum([...combinedSnapshots.map(r=>r.d1),combinedDO]),rollback:sum([...restoredSnapshots.map(r=>r.d1),restoredDO])};
 assert.equal(steadySnapshotComparison.steady.statements,steadySnapshotComparison.before.statements-2*size);
 assert.equal(steadySnapshotComparison.rollback.statements,steadySnapshotComparison.before.statements);
 assert.ok(combinedDO.statements>0,'combined snapshot used DO public read');
 for(const [name,d1] of Object.entries(steadySnapshotComparison))assertOnlyExpectedWrites(d1,0,'steady snapshot '+name);
 console.log('NATIVE_STEADY_SNAPSHOT_AUDIT '+JSON.stringify({size,...steadySnapshotComparison}));

 // Test both public read paths on the same live isolated DO and exact data.
 const atomicProbe=enabled=>fetch(base+'/__local-meter-public-atomic',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled})}).then(r=>r.json());
 const publicSequential=await atomicProbe(false),publicAtomic=await atomicProbe(true),publicAtomicRollback=await atomicProbe(false);
 assert.deepEqual(publicAtomic.snapshot,publicSequential.snapshot);
 assert.deepEqual(publicAtomicRollback.snapshot,publicSequential.snapshot);
 assert.equal(publicSequential.d1.statements,3);
 assert.equal(publicAtomic.d1.statements,2);
 assert.equal(publicAtomicRollback.d1.statements,3);
 for(const sample of [publicSequential,publicAtomic,publicAtomicRollback])assert.equal(sample.d1.written,0);
 const atomicPublicComparison={size,before:publicSequential.d1,after:publicAtomic.d1,rollback:publicAtomicRollback.d1};
 console.log('NATIVE_ATOMIC_PUBLIC_AUDIT '+JSON.stringify(atomicPublicComparison));

 // Use real D1 metadata for identical timestamp upserts via shared SQL helper.
 const duplicateComparison=await fetch(base+'/__local-meter-dedup',{method:'POST'}).then(r=>r.json());
 assert.equal(duplicateComparison.size,size);
 assert.equal(duplicateComparison.after.written,0);
 assert.equal(duplicateComparison.renewal.written,size);
 assert.equal(duplicateComparison.rollback.written,duplicateComparison.before.written);
 console.log('NATIVE_DUPLICATE_PRESENCE_AUDIT '+JSON.stringify(duplicateComparison));
 // Isolated synthetic RuneLite pairings, no real plugin or user account.
 await Promise.all(clients.map(c=>request('/api/radio/listeners',{clientId:c.id,enabled:true},'heartbeat',c,{'X-Local-Presence-Steady':'true'})));
 assert.equal((await fetch(base+'/__local-meter-skip-pairings',{method:'POST'}).then(r=>r.json())).size,size);
 const statusBurst=enabled=>Promise.all(clients.map(c=>request('/api/radio/plugin/skip-status',{token:'local-rune-lite-token-'+c.id+'-0000000000',videoId:track.state.video_id,startedAt:track.state.started_at},'skip-status',c,{'X-Local-Skip-Status-Exact':String(enabled)})));
 const priorStatus=await statusBurst(false),exactStatus=await statusBurst(true),rollbackStatus=await statusBurst(false);
 for(let i=0;i<size;i++){
  assert.equal(priorStatus[i].data.active,true);
  assert.equal(priorStatus[i].data.listeners,size);
  assert.deepEqual(exactStatus[i].data,priorStatus[i].data);
  assert.deepEqual(rollbackStatus[i].data,priorStatus[i].data);
 }
 const skipStatusComparison={size,before:sum(priorStatus.map(r=>r.d1)),after:sum(exactStatus.map(r=>r.d1)),rollback:sum(rollbackStatus.map(r=>r.d1))};
 assert.equal(skipStatusComparison.before.statements,6*size);
 assert.equal(skipStatusComparison.after.statements,4*size);
 assert.equal(skipStatusComparison.rollback.statements,6*size);
 for(const [name,d1] of Object.entries(skipStatusComparison).filter(([key])=>key!=='size'))assertOnlyExpectedWrites(d1,0,'skip status '+name);
 console.log('NATIVE_SKIP_STATUS_EXACT_AUDIT '+JSON.stringify(skipStatusComparison));
 // Baseline unscoped sockets coexist with explicitly scoped actual upgrades.
 // The radio frame is an ordered sentinel following the unrelated frames.
 phase='scope-comparison';
 const scoped=Array.from({length:size},()=>({ws:new NativeSocket(base.replace('http:','ws:')+'/api/realtime?scope=radio'),frames:[]}));
 for(const c of scoped)c.ws.on('message',raw=>c.frames.push(JSON.parse(raw.toString())));
 await until(()=>scoped.every(c=>c.ws.readyState===WebSocket.OPEN&&c.frames.some(m=>m.type==='presence-ready')),'all scoped native sockets ready');
 const publish=topic=>fetch(base+'/__local-meter-publish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({topic})}).then(r=>r.json());
 const unrelated=['chat','header-announcements','boss-week','discord-events'];
 const toggleTags=enabled=>fetch(base+'/__local-meter-scope-tags',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled})}).then(r=>r.json());
 const tagCounts=await toggleTags(false);
 assert.deepEqual(tagCounts,{all:2*size,tagged:2*size,allTopics:size});
 const fanout=async()=>{
  for(const c of scoped)c.frames.length=0;
  let delivered=0;
  for(const topic of unrelated){const r=await publish(topic);assert.equal(r.delivered,size);delivered+=r.delivered;}
  assert.equal((await publish('radio')).delivered,2*size);
  await until(()=>scoped.every(c=>c.frames.some(m=>m.type==='invalidate'&&m.topic==='radio')),'radio invalidation received by scoped native sockets');
  assert.ok(scoped.every(c=>!c.frames.some(m=>m.type==='invalidate'&&unrelated.includes(m.topic))));
  return {unrelatedDelivered:delivered,radioDelivered:2*size};
 };
 const beforeTags=await fanout();
 assert.deepEqual(await toggleTags(true),tagCounts);
 const afterTags=await fanout();
 await toggleTags(false);
 const rolledBackTags=await fanout();
 assert.deepEqual(afterTags,beforeTags);
 assert.deepEqual(rolledBackTags,beforeTags);
 const scopeTagComparison={size,tagCounts,before:beforeTags,after:afterTags,rollback:rolledBackTags};
 console.log('NATIVE_SCOPE_TAG_AUDIT '+JSON.stringify(scopeTagComparison));
 const scopeComparison={size,unrelatedBefore:4*size,unrelatedAfter:0,radioDelivered:2*size};
 console.log('NATIVE_RADIO_SCOPE_AUDIT '+JSON.stringify(scopeComparison));
 for(const c of scoped)c.ws.terminate();
 // Sequential unanimous queue vote probes use a fresh synthetic track per
 // variant; refresh listeners regularly outside the measured vote requests.
 const queueVoteBurst=async(variant,enabled)=>{
  const seeded=await fetch(base+'/__local-meter-queue-vote-seed',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({variant})}).then(r=>r.json());
  assert.ok(Number.isSafeInteger(seeded.queueId)&&seeded.queueId>0);
  const responses=[];
  for(let i=0;i<size;i++){
   if(i%25===0)await Promise.all(clients.map(c=>request('/api/radio/listeners',{clientId:c.id,enabled:true},'heartbeat',c,{'X-Local-Presence-Steady':'true'})));
   const c=clients[i],r=await request('/api/radio/queue-skip',{clientId:c.id,queueId:seeded.queueId},'queue-skip',c,{'X-Local-Queue-Skip-Schema':String(enabled)});
   assert.deepEqual(r.data,{success:true,votes:i+1,listeners:size,removed:i===size-1});
   responses.push(r);
  }
  return sum(responses.map(r=>r.d1));
 };
 const queueSkipComparison={size,before:await queueVoteBurst(0,false),after:await queueVoteBurst(1,true),rollback:await queueVoteBurst(2,false)};
 assert.equal(queueSkipComparison.before.statements,9*size+2);
 assert.equal(queueSkipComparison.after.statements,7*size+2);
 assert.equal(queueSkipComparison.rollback.statements,9*size+2);
 console.log('NATIVE_QUEUE_SKIP_SCHEMA_AUDIT '+JSON.stringify(queueSkipComparison));
 const report={size,scope:'local Workerd + migrated D1; fallback with original indexed listener count vs healthy WebSocket plus exact count/guard; measured D1 meta per actual request, first via all; synthetic active radio state and heartbeats; steady windows exclude DOM, YouTube, admin, telemetry and real RuneLite; separate telemetry burst measures actual D1',before,after,pollSpreadComparison,snapshotComparison,telemetryComparison,presenceComparison,steadyComparison,publicComparison,steadySnapshotComparison,atomicPublicComparison,duplicateComparison,skipStatusComparison,scopeComparison,scopeTagComparison,queueSkipComparison,reduction:1-(after.totalHttp/after.elapsedMs)/(before.totalHttp/before.elapsedMs),outage,outageMs,reconnectMs,fanoutMs,allRecovered:true,ws:{attempts:transport.filter(x=>x.event==='attempt').length,opened:transport.filter(x=>x.event==='open').length,blockedAttempts:transport.filter(x=>x.event==='attempt'&&x.blocked).length},errors:records.filter(r=>!r.ok)};
 assert.deepEqual(report.errors,[]);
 console.log('REALTIME_NATIVE_LOAD_AUDIT '+JSON.stringify(report));
 writeFileSync('realtime-load-report.json',JSON.stringify(report,null,2));
}finally{
 for(const c of clients)stop(c);
 for(const timer of heartbeatTimers)clearInterval(timer);
 for(const socket of [...sockets])socket.terminate();
 unavailable.close();
 writeFileSync('realtime-load-raw.json',JSON.stringify({records,transport}));
}

