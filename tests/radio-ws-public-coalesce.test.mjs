import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {RealtimeHub} from '../src/realtime/hub.mjs';
import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';
import {handleRadioQueue} from '../src/routes/radio-queue.mjs';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';
import {expiryGuardSchema} from '../scripts/radio-expiry-guard-schema.mjs';
const id=i=>'test-client-'+String(i).padStart(4,'0');
function fixture(size){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER);
 CREATE TABLE radio_plugin_status(id INTEGER PRIMARY KEY,listener_count INTEGER);
 CREATE TABLE radio_plugin_events(id INTEGER PRIMARY KEY,message TEXT,created_at INTEGER);
 CREATE TABLE radio_plugin_listener_events(id INTEGER PRIMARY KEY,message TEXT,created_at INTEGER);
 CREATE TABLE radio_listener_status(id INTEGER PRIMARY KEY,has_listeners INTEGER);
 CREATE TABLE radio_state(id INTEGER PRIMARY KEY,current_queue_id INTEGER,video_id TEXT,started_at INTEGER,updated_at INTEGER);
 CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,video_id TEXT,title TEXT,thumbnail_url TEXT,requested_by TEXT,created_at INTEGER,status TEXT,queue_position INTEGER);
 CREATE TABLE radio_queue_skip_votes(client_id TEXT,queue_id INTEGER,voted_at INTEGER,PRIMARY KEY(client_id,queue_id));
 CREATE TABLE radio_skip_votes(client_id TEXT NOT NULL,video_id TEXT NOT NULL,started_at INTEGER NOT NULL,voted_at INTEGER NOT NULL,PRIMARY KEY(client_id,video_id,started_at));
 CREATE INDEX idx_radio_queue_skip_votes_queue ON radio_queue_skip_votes(queue_id);
 CREATE INDEX idx_radio_skip_votes_track ON radio_skip_votes(video_id,started_at);
 CREATE TABLE radio_banned_tracks(video_id TEXT);
 CREATE TABLE radio_plugin_pairings(token_hash TEXT,client_id TEXT,created_at INTEGER);
 CREATE TABLE radio_plugin_nicks(token_hash TEXT,nick TEXT);
 INSERT INTO radio_listener_status VALUES(1,1);
 INSERT INTO radio_state VALUES(1,1,'abcdefghijk',123,123);
 INSERT INTO radio_queue VALUES(1,'abcdefghijk','Playing',NULL,'Public',123,'playing',1),(2,'lmnopqrstuv','Queued',NULL,'Public',124,'queued',2);
 `);
 db.prepare('INSERT INTO radio_plugin_status VALUES(1,?)').run(Math.min(size,50));
 const now=Date.now();
 for(let i=0;i<size;i++){
  db.prepare('INSERT INTO radio_listeners VALUES(?,?)').run(id(i),now);
  db.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?,?)').run('pair'+i,id(i),now);
  db.prepare('INSERT INTO radio_plugin_nicks VALUES(?,?)').run('pair'+i,'Nick'+i);
  if(i%2===0){db.prepare('INSERT INTO radio_queue_skip_votes VALUES(?,?,?)').run(id(i),2,now);db.prepare('INSERT INTO radio_skip_votes VALUES(?,?,?,?)').run(id(i),'abcdefghijk',123,now);}
 }
 for(const sql of [...exactListenerCountSchema,...expiryGuardSchema])db.exec(sql);
 let statements=0,writes=0;
 const D1={prepare(sql){const stmt=db.prepare(sql);let params=[];let wrapper={bind(...args){params=args;return this;},async first(){statements++;return stmt.get(...params)||null;},async all(){statements++;return {results:stmt.all(...params)};},async run(){statements++;const r=stmt.run(...params);writes+=Number(r.changes);return {meta:{changes:Number(r.changes)}};}};return wrapper;},async batch(items){db.exec('BEGIN');try{const results=[];for(const item of items){try{results.push(await item.all());}catch(e){throw e;}}db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
 // D1 batch distinguishes SELECT and mutation metadata. Serialize batches to
 // emulate atomic D1 transactions on one SQLite connection.
 const prepare=D1.prepare;D1.prepare=sql=>{const x=prepare(sql);x.read=/^SELECT/i.test(sql);return x;};
 let chain=Promise.resolve();D1.batch=items=>{const pending=chain.then(async()=>{db.exec('BEGIN');try{const out=[];for(const item of items)out.push(item.read?await item.all():await item.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}});chain=pending.catch(()=>{});return pending;};
 const env={DB:D1,RADIO_EXACT_COUNT_SCHEMA_READY:'true',RADIO_EXPIRY_SCAN_GUARD_READY:'true',RADIO_HEARTBEAT_SCHEMA_READY:'true',RADIO_SKIP_SCHEMA_READY:'true',RADIO_PAIRING_SCHEMA_READY:'true',RADIO_SNAPSHOT_EXACT_COUNT_READY:'true',RADIO_PRESENCE_WS_ENABLED:'true',RADIO_PUBLIC_COALESCE_ENABLED:'true',REALTIME_ENABLED:'true'};
 let hub=new RealtimeHub({getWebSockets:()=>[]},env);
 env.REALTIME_HUB={idFromName:()=>1,get:()=>hub};
 return {db,env,hub,metrics:()=>({statements,writes}),restart(){hub=new RealtimeHub({getWebSockets:()=>[]},env);return hub;}};
}
function socket(){let attachment={presence:true,lastAt:0,clientId:null};return {messages:[],closed:[],deserializeAttachment:()=>attachment,serializeAttachment:a=>{attachment=a;},send(raw){this.messages.push(JSON.parse(raw));},close(...args){this.closed.push(args);}};}
const msg=(i,requestId=1)=>JSON.stringify({version:1,type:'presence-refresh',clientId:id(i),requestId});
async function post(f,i,enabled=true){const url=new URL('https://example.test/api/radio/listeners');return (await handleRadioListeners(new Request(url,{method:'POST',body:JSON.stringify({clientId:id(i),enabled})}),f.env,url)).json();}
async function get(f,i){const url=new URL('https://example.test/api/radio?clientId='+id(i));const response=await handleRadioQueue(new Request(url),f.env,url,async()=>{});assert.equal(response.status,200);const {serverNow,...data}=await response.json();return data;}
const delta=(a,b)=>({statements:b.statements-a.statements,writes:b.writes-a.writes});
test('five sizes: exact presence, private vote and pairing parity, public singleflight and rollback',async()=>{
 for(const size of [1,10,25,50,100]){
  const f=fixture(size),sockets=Array.from({length:size},socket);
  let a=f.metrics();for(let i=0;i<size;i++)assert.equal((await post(f,i)).count,size);let b=f.metrics();
  for(let i=0;i<size;i++){await f.hub.webSocketMessage(sockets[i],msg(i));assert.deepEqual(sockets[i].messages.at(-1),{version:1,type:'presence-ack',requestId:1,success:true,count:size});}
  let c=f.metrics();
  f.env.RADIO_PUBLIC_COALESCE_ENABLED='false';
  const before=await Promise.all(sockets.map((_,i)=>get(f,i)));let d=f.metrics();
  f.env.RADIO_PUBLIC_COALESCE_ENABLED='true';
  const after=await Promise.all(sockets.map((_,i)=>get(f,i)));let e=f.metrics();
  assert.deepEqual(after,before);
  for(let i=0;i<size;i++){assert.equal(after[i].pairedNick,'Nick'+i);assert.equal(after[i].queue[0].skipVotedByMe,i%2===0?1:0);}
  const publicOnly=await f.hub.readRadioPublic();
  assert.deepEqual(Object.keys(publicOnly).sort(),['queue','skipVotes','state']);
  assert.ok(!('skipVotedByMe' in publicOnly.queue[0]));
  const previous=await f.hub.readRadioPublic();f.db.exec("UPDATE radio_queue SET title='New' WHERE id=2");const fresh=await f.hub.readRadioPublic();assert.notEqual(previous.queue[0].title,fresh.queue[0].title);
  console.log('WS_PUBLIC_LOCAL_AUDIT '+JSON.stringify({size,presence:{before:{http:size,...delta(a,b)},after:{http:0,ws:size,...delta(b,c)}},public:{before:delta(c,d),after:delta(d,e)}}));
  // Simulated eviction: new instance must honor serialized attachment limit.
  const revived=f.restart();await revived.webSocketMessage(sockets[0],msg(0,2));assert.equal(sockets[0].messages.at(-1).success,false);
  await revived.webSocketMessage(sockets[0],msg(1,3));assert.equal(sockets[0].closed.at(-1)[0],1008);
  f.db.close();
 }
});
test('late WS cannot recreate expired/removed listener, flag off and malformed messages fail closed',async()=>{
 const f=fixture(2);
 assert.equal((await post(f,0,false)).count,1);
 const s=socket();await f.hub.webSocketMessage(s,msg(0));assert.equal(s.messages.at(-1).success,false);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_listeners').get().n,1);
 f.db.prepare('UPDATE radio_listeners SET last_seen=? WHERE client_id=?').run(Date.now()-46000,id(1));
 const other=socket();await f.hub.webSocketMessage(other,msg(1));assert.equal(other.messages.at(-1).success,false);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_listeners').get().n,0);
 const restored=await post(f,1);assert.equal(restored.count,1);
 f.env.RADIO_PRESENCE_WS_ENABLED='false';const disabled=socket();await f.hub.webSocketMessage(disabled,msg(1));assert.equal(disabled.closed.at(-1)[0],1008);
 f.db.close();
});


test('steady presence fast path: five sizes, HTTP and WS, exact count and flag rollback',async()=>{
 for(const size of [1,10,25,50,100]){
  const f=fixture(size);
  const a=f.metrics();
  for(let i=0;i<size;i++)assert.equal((await post(f,i)).count,size);
  const b=f.metrics();
  f.env.RADIO_PRESENCE_STEADY_READY='true';
  const after=await Promise.all(Array.from({length:size},(_,i)=>post(f,i)));
  assert.ok(after.every(r=>r.success&&r.count===size));
  const c=f.metrics();
  const sockets=Array.from({length:size},socket);
  await Promise.all(sockets.map((s,i)=>f.hub.webSocketMessage(s,msg(i))));
  assert.ok(sockets.every(s=>s.messages.at(-1).success&&s.messages.at(-1).count===size));
  const d=f.metrics();
  f.env.RADIO_PRESENCE_STEADY_READY='false';
  for(let i=0;i<size;i++)assert.equal((await post(f,i)).count,size);
  const e=f.metrics();
  assert.deepEqual(delta(a,b),{statements:7*size,writes:size});
  assert.deepEqual(delta(b,c),{statements:4*size,writes:size});
  assert.deepEqual(delta(c,d),delta(b,c));
  assert.deepEqual(delta(d,e),delta(a,b));
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_plugin_listener_events').get().n,0);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_queue').get().n,2);
  console.log('STEADY_PRESENCE_LOCAL_AUDIT '+JSON.stringify({size,before:delta(a,b),http:delta(b,c),ws:delta(c,d),rollback:delta(d,e)}));
  f.db.close();
 }
});
test('steady presence still reconciles expiry, joins, status drift, and last departure',async()=>{
 const f=fixture(2);
 f.env.RADIO_PRESENCE_STEADY_READY='true';
 f.db.prepare('UPDATE radio_listeners SET last_seen=? WHERE client_id=?').run(Date.now()-46000,id(1));
 const s=socket();await f.hub.webSocketMessage(s,msg(0));
 assert.equal(s.messages.at(-1).count,1);
 assert.equal(f.db.prepare('SELECT listener_count FROM radio_plugin_status').get().listener_count,1);
 const late=socket();await f.hub.webSocketMessage(late,msg(1));
 assert.equal(late.messages.at(-1).success,false);
 assert.equal((await post(f,1)).count,2);
 assert.equal(f.db.prepare('SELECT listener_count FROM radio_plugin_status').get().listener_count,2);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_plugin_listener_events').get().n,1);
 f.db.exec('UPDATE radio_listener_status SET has_listeners=0');
 assert.equal((await post(f,0)).count,2);
 assert.equal(f.db.prepare('SELECT has_listeners FROM radio_listener_status').get().has_listeners,1);
 assert.equal((await post(f,1,false)).count,1);
 assert.equal((await post(f,0,false)).count,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_queue').get().n,0);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_plugin_events').get().n,1);
 assert.equal(f.db.prepare('SELECT has_listeners FROM radio_listener_status').get().has_listeners,0);
 assert.equal(f.db.prepare('SELECT listener_count FROM radio_plugin_status').get().listener_count,0);
 f.db.close();
});

test('identical HTTP timestamp upserts are skipped, real renewals and expiry retain exact semantics',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,10,25,50,100]){
   now=1000000;
   const f=fixture(size);
   f.env.RADIO_PRESENCE_STEADY_READY='true';
   const a=f.metrics();
   for(let i=0;i<size;i++)assert.equal((await post(f,i)).count,size);
   const b=f.metrics();
   f.env.RADIO_PRESENCE_DEDUP_ENABLED='true';
   for(let i=0;i<size;i++)assert.equal((await post(f,i)).count,size);
   const c=f.metrics();
   assert.equal(delta(a,b).writes,size);
   assert.equal(delta(b,c).writes,0);
   now+=15000;
   for(let i=0;i<size;i++)assert.equal((await post(f,i)).count,size);
   const d=f.metrics();
   assert.equal(delta(c,d).writes,size);
   assert.equal(f.db.prepare('SELECT MIN(last_seen) AS t FROM radio_listeners').get().t,now);
   f.env.RADIO_PRESENCE_DEDUP_ENABLED='false';
   for(let i=0;i<size;i++)assert.equal((await post(f,i)).count,size);
   const e=f.metrics();
   assert.equal(delta(d,e).writes,size);
   console.log('PRESENCE_DUPLICATE_LOCAL_AUDIT '+JSON.stringify({size,before:delta(a,b),after:delta(b,c),realRenewal:delta(c,d),rollback:delta(d,e)}));
   // Equality at the exact 45s boundary is active, one ms later expires.
   f.env.RADIO_PRESENCE_DEDUP_ENABLED='true';
   now+=45000;
   assert.equal((await get(f,0)).listenerCount,size);
   now++;
   assert.equal((await get(f,0)).listenerCount,0);
   assert.equal((await post(f,0)).count,1);
   assert.equal((await post(f,0,false)).count,0);
   assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_queue').get().n,0);
   f.db.close();
  }
 }finally{Date.now=realNow;}
});

test('radio-scoped attachment survives a real renewal and hub recreation',async()=>{
 const f=fixture(1),s=socket();
 s.serializeAttachment({presence:true,lastAt:0,clientId:null,radioOnly:true});
 f.env.REALTIME_RADIO_SCOPE_ENABLED='true';
 await f.hub.webSocketMessage(s,msg(0));
 assert.equal(s.messages.at(-1).success,true);
 assert.equal(s.deserializeAttachment().radioOnly,true);
 const revived=new RealtimeHub({getWebSockets:()=>[s]},f.env);
 assert.equal(revived.publish('chat'),0);
 assert.equal(revived.publish('radio'),1);
 f.env.REALTIME_RADIO_SCOPE_ENABLED='false';
 assert.equal(revived.publish('chat'),1);
 f.db.close();
});

test('stable snapshot omits redundant status checks, preserves private response and rollback at five sizes',async()=>{
 for(const size of [1,10,25,50,100]){
  const f=fixture(size);
  const clients=Array.from({length:size},(_,i)=>i);
  f.env.RADIO_PUBLIC_COALESCE_ENABLED='false';
  await get(f,0); // warm the fixture and clear SQLite's previous mutation metadata for no-op DDL.
  const a=f.metrics(),baseline=await Promise.all(clients.map(i=>get(f,i))),b=f.metrics();
  f.env.RADIO_SNAPSHOT_STEADY_READY='true';
  const after=await Promise.all(clients.map(i=>get(f,i))),c=f.metrics();
  assert.deepEqual(after,baseline);
  assert.equal(delta(b,c).statements,delta(a,b).statements-2*size);
  assert.equal(delta(b,c).writes,0);
  f.env.RADIO_PUBLIC_COALESCE_ENABLED='true';
  const combined=await Promise.all(clients.map(i=>get(f,i))),d=f.metrics();
  assert.deepEqual(combined,baseline);
  f.env.RADIO_SNAPSHOT_STEADY_READY='false';
  f.env.RADIO_PUBLIC_COALESCE_ENABLED='false';
  assert.deepEqual(await Promise.all(clients.map(i=>get(f,i))),baseline);
  const e=f.metrics();
  assert.deepEqual(delta(d,e),delta(a,b));
  console.log('STEADY_SNAPSHOT_LOCAL_AUDIT '+JSON.stringify({size,before:delta(a,b),steady:delta(b,c),combined:delta(c,d),rollback:delta(d,e)}));
  f.db.close();
 }
});

test('stable snapshot reconciles drift and preserves exact expiry and final queue clearing',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  const f=fixture(2);
  f.env.RADIO_SNAPSHOT_STEADY_READY='true';
  f.db.exec('UPDATE radio_listener_status SET has_listeners=0');
  assert.equal((await get(f,0)).listenerCount,2);
  assert.equal(f.db.prepare('SELECT has_listeners FROM radio_listener_status').get().has_listeners,1);
  now+=45000;
  assert.equal((await get(f,0)).listenerCount,2);
  now++;
  const empty=await get(f,0);assert.equal(empty.listenerCount,0);assert.equal(empty.state,null);assert.deepEqual(empty.queue,[]);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_queue').get().n,0);
  assert.equal(f.db.prepare('SELECT has_listeners FROM radio_listener_status').get().has_listeners,0);
  assert.equal((await post(f,0)).count,1);
  assert.equal((await get(f,0)).listenerCount,1);
  f.db.close();
 }finally{Date.now=realNow;}
});

test('atomic public snapshot batches state, queue and track votes in a single transaction; five sizes and rollback',async()=>{
 for(const size of [1,10,25,50,100]){
  const f=fixture(size);
  const clients=Array.from({length:size},(_,i)=>i);
  f.env.RADIO_SNAPSHOT_STEADY_READY='true';
  await get(f,0);
  const beforeMetrics=f.metrics();
  const before=await Promise.all(clients.map(i=>get(f,i)));
  const afterBaseline=f.metrics();
  f.env.RADIO_PUBLIC_ATOMIC_READY='true';
  const after=await Promise.all(clients.map(i=>get(f,i)));
  const afterAtomic=f.metrics();
  assert.deepEqual(after,before);
  assert.deepEqual(delta(afterBaseline,afterAtomic),{statements:delta(beforeMetrics,afterBaseline).statements-1,writes:0});
  // Direct public read has two statements in one batch, rather than three
  // separate invocations. Verify private fields are absent from this object.
  const source=f.env.DB;
  let batches=0;
  f.env.DB={prepare:source.prepare,batch(items){batches++;return source.batch(items);}};
  const m=f.metrics(),publicOnly=await f.hub.readRadioPublic(),n=f.metrics();
  assert.equal(batches,1);
  assert.equal(delta(m,n).statements,2);
  assert.deepEqual(Object.keys(publicOnly).sort(),['queue','skipVotes','state']);
  assert.ok(!('public_skip_count' in publicOnly.state));
  assert.ok(!('skipVotedByMe' in publicOnly.queue[0]));
  f.env.DB=source;
  f.env.RADIO_PUBLIC_ATOMIC_READY='false';
  const rolled=await Promise.all(clients.map(i=>get(f,i)));
  const end=f.metrics();
  assert.deepEqual(rolled,before);
  assert.deepEqual(delta(n,end),delta(beforeMetrics,afterBaseline));
  console.log('ATOMIC_PUBLIC_LOCAL_AUDIT '+JSON.stringify({size,before:delta(beforeMetrics,afterBaseline),after:delta(afterBaseline,afterAtomic),rollback:delta(n,end),publicCallsBefore:3,publicCallsAfter:1}));
  f.db.close();
 }
});

test('atomic public snapshot matches legacy for no state, stopped track, changed queue and hub failure',async()=>{
 const f=fixture(2);
 for(const sql of [
  "UPDATE radio_state SET video_id=NULL,current_queue_id=NULL,started_at=NULL",
  "DELETE FROM radio_state",
  "INSERT INTO radio_state VALUES(1,2,'lmnopqrstuv',456,456); UPDATE radio_queue SET title='New' WHERE id=2"
 ]){
  f.db.exec(sql);
  f.env.RADIO_PUBLIC_ATOMIC_READY='false';
  const old=await f.hub.readRadioPublic();
  f.env.RADIO_PUBLIC_ATOMIC_READY='true';
  assert.deepEqual(JSON.parse(JSON.stringify(await f.hub.readRadioPublic())),JSON.parse(JSON.stringify(old)));
 }
 const expected=await get(f,0);
 const hub=f.env.REALTIME_HUB;
 f.env.REALTIME_HUB={idFromName:()=>1,get:()=>({readRadioPublic(){throw Error('DO unavailable');}})};
 assert.deepEqual(await get(f,0),expected);
 f.env.REALTIME_HUB=hub;
 f.db.close();
});

test('RuneLite skip-status uses atomic exact listener count: five sizes, private votes and rollback',async()=>{
 const {handleRadioSkip}=await import('../src/routes/radio-skip.mjs');
 const {sha256}=await import('../src/auth.mjs');
 const token=i=>'plugin-test-token-'+String(i).padStart(24,'0');
 for(const size of [1,10,25,50,100]){
  const f=fixture(size);
  const clients=Array.from({length:size},(_,i)=>i);
  for(const i of clients)f.db.prepare('UPDATE radio_plugin_pairings SET token_hash=? WHERE client_id=?').run(await sha256(token(i)),id(i));
  const status=async(i,videoId='abcdefghijk',startedAt=123)=>{
   const url=new URL('https://example.test/api/radio/plugin/skip-status');
   const r=await handleRadioSkip(new Request(url,{method:'POST',body:JSON.stringify({token:token(i),videoId,startedAt})}),f.env,url,()=>{});
   assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');return r.json();
  };
  await status(0); // settle SQLite mutation metadata before counting no-op cleanup
  const a=f.metrics(),before=await Promise.all(clients.map(i=>status(i))),b=f.metrics();
  f.env.RADIO_SKIP_STATUS_EXACT_READY='true';
  const after=await Promise.all(clients.map(i=>status(i))),c=f.metrics();
  assert.deepEqual(after,before);
  for(const i of clients)assert.deepEqual(after[i],{active:true,votes:Math.ceil(size/2),listeners:size,voted:i%2===0});
  assert.equal(delta(a,b).statements,6*size);
  assert.equal(delta(b,c).statements,4*size);
  assert.equal(delta(a,b).writes,0);assert.equal(delta(b,c).writes,0);
  f.env.RADIO_SKIP_STATUS_EXACT_READY='false';
  const rollback=await Promise.all(clients.map(i=>status(i))),d=f.metrics();
  assert.deepEqual(rollback,before);assert.deepEqual(delta(c,d),delta(a,b));
  console.log('SKIP_STATUS_EXACT_LOCAL_AUDIT '+JSON.stringify({size,before:delta(a,b),after:delta(b,c),rollback:delta(c,d)}));
  f.env.RADIO_SKIP_STATUS_EXACT_READY='true';
  assert.deepEqual(await status(size+1),{active:false,votes:0,listeners:0,voted:false});
  assert.deepEqual(await status(0,'lmnopqrstuv',456),{active:true,votes:0,listeners:0,voted:false,trackChanged:true});
  f.db.prepare('UPDATE radio_listeners SET last_seen=? WHERE client_id=?').run(Date.now()-46000,id(0));
  assert.deepEqual(await status(0),{active:false,votes:0,listeners:0,voted:false});
  if(size>1)assert.equal((await status(1)).listeners,size-1);
  f.env.RADIO_SKIP_STATUS_EXACT_READY='false';
  assert.deepEqual(await status(0),{active:false,votes:0,listeners:0,voted:false});
  f.db.close();
 }
});

test('queue skip bootstrap opt-in preserves unanimous removal, duplicate vote, expired listener and rollback for five sizes',async()=>{
 const {handleQueueSkip}=await import('../src/routes/radio-queue-skip.mjs');
 for(const size of [1,10,25,50,100]){
  const run=async(flag)=>{
   const f=fixture(size);
   f.env.RADIO_QUEUE_SKIP_SCHEMA_READY=String(flag);
   f.db.exec('DELETE FROM radio_queue_skip_votes');
   const vote=async i=>{
    const url=new URL('https://example.test/api/radio/queue-skip');
    const r=await handleQueueSkip(new Request(url,{method:'POST',body:JSON.stringify({clientId:id(i),queueId:2})}),f.env,url);
    return {status:r.status,body:await r.json()};
   };
   const a=f.metrics(),responses=[];
   for(let i=0;i<size;i++)responses.push(await vote(i));
   const b=f.metrics();
   for(let i=0;i<size;i++)assert.deepEqual(responses[i],{status:200,body:{success:true,votes:i+1,listeners:size,removed:i===size-1}});
   assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_queue WHERE id=2').get().n,0);
   assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_queue_skip_votes').get().n,0);
   assert.equal(f.db.prepare('SELECT video_id FROM radio_state WHERE id=1').get().video_id,'abcdefghijk');
   assert.equal((await vote(0)).status,409);
   f.db.exec("INSERT INTO radio_queue VALUES(2,'lmnopqrstuv','Queued',NULL,'Public',124,'queued',2)");
   if(size>1){assert.equal((await vote(0)).body.votes,1);assert.equal((await vote(0)).body.votes,1);}
   f.db.prepare('UPDATE radio_listeners SET last_seen=? WHERE client_id=?').run(Date.now()-46000,id(0));
   assert.equal((await vote(0)).status,403);
   f.db.close();
   return {statements:delta(a,b).statements,responses};
  };
  const old=await run(false),optimized=await run(true),rollback=await run(false);
  assert.deepEqual(optimized.responses,old.responses);
  assert.deepEqual(rollback,old);
  assert.equal(optimized.statements,old.statements-2*size);
  console.log('QUEUE_SKIP_SCHEMA_LOCAL_AUDIT '+JSON.stringify({size,before:old.statements,after:optimized.statements,rollback:rollback.statements}));
 }
 // Empty legacy table/index remains self-bootstrap capable when readiness
 // is off or its parent skip schema is not ready.
 const f=fixture(1);
 f.env.RADIO_QUEUE_SKIP_SCHEMA_READY='true';f.env.RADIO_SKIP_SCHEMA_READY='false';
 f.db.exec('DROP TABLE radio_queue_skip_votes');
 const url=new URL('https://example.test/api/radio/queue-skip');
 const r=await handleQueueSkip(new Request(url,{method:'POST',body:JSON.stringify({clientId:id(0),queueId:2})}),f.env,url);
 assert.deepEqual(await r.json(),{success:true,votes:1,listeners:1,removed:true});
 assert.ok(f.db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_radio_queue_skip_votes_queue'").get());
 f.db.close();
});

test('website and synthetic RuneLite votes share one unanimous track transition; auto-advance and rollback',async()=>{
 const {handleRadioSkip}=await import('../src/routes/radio-skip.mjs');
 const {sha256}=await import('../src/auth.mjs');
 const previous=Date.now; Date.now=()=>2000000;
 try{
  for(const size of [1,10,25,50,100]){
   const run=async(optimized)=>{
    const f=fixture(size);
    f.env.RADIO_PUBLIC_ATOMIC_READY=String(optimized);
    f.env.RADIO_SKIP_STATUS_EXACT_READY=String(optimized);
    f.env.RADIO_SNAPSHOT_STEADY_READY=String(optimized);
    f.db.exec("DELETE FROM radio_skip_votes; INSERT INTO radio_queue VALUES(3,'12345678901','Next',NULL,'Public',125,'queued',3)");
    const token=i=>'plugin-test-token-'+String(i).padStart(24,'0');
    for(let i=0;i<size;i++)f.db.prepare('UPDATE radio_plugin_pairings SET token_hash=? WHERE client_id=?').run(await sha256(token(i)),id(i));
    const call=async(path,body)=>{
     const url=new URL('https://example.test'+path),request=new Request(url,{method:'POST',body:JSON.stringify(body)});
     const r=path==='/api/radio/advance'?await handleRadioQueue(request,f.env,url,async()=>{}):await handleRadioSkip(request,f.env,url,async()=>{});
     return {status:r.status,body:await r.json()};
    };
    const track={videoId:'abcdefghijk',startedAt:123},results=[];
    const pluginStatus=i=>call('/api/radio/plugin/skip-status',{token:token(i),...track});
    assert.deepEqual((await pluginStatus(0)).body,{active:true,votes:0,listeners:size,voted:false});
    for(let i=0;i<size;i++){
     const r=i%2===0?await call('/api/radio/plugin/skip',{token:token(i),...track}):await call('/api/radio/skip',{clientId:id(i),...track});
     assert.deepEqual(r,{status:200,body:{success:true,votes:i+1,listeners:size,skipped:i===size-1}});
     results.push(r);
     if(i<size-1){
      assert.equal((await pluginStatus(i)).body.voted,true);
      assert.equal((await pluginStatus(size-1)).body.voted,false);
      assert.equal((await get(f,i)).skipVoteCount,i+1);
     }
    }
    const current=await get(f,0);
    assert.equal(current.state.video_id,'lmnopqrstuv');assert.equal(current.skipVoteCount,0);
    assert.equal((await pluginStatus(0)).body.trackChanged,true);
    assert.equal((await call('/api/radio/plugin/skip',{token:token(0),...track})).status,409);
    assert.equal((await call('/api/radio/advance',track)).status,409);
    assert.deepEqual(await call('/api/radio/advance',{videoId:current.state.video_id,startedAt:current.state.started_at}),{status:200,body:{success:true}});
    assert.equal((await get(f,0)).state.video_id,'12345678901');
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM radio_queue WHERE status='playing'").get().n,1);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_skip_votes').get().n,0);
    for(let i=0;i<size;i++)assert.equal((await post(f,i,false)).count,size-i-1);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_queue').get().n,0);
    f.db.close();
    return results;
   };
   assert.deepEqual(await run(true),await run(false));
   console.log('RADIO_VOTE_TRANSITION_LOCAL_AUDIT '+JSON.stringify({size,webAndPluginVotes:size,unanimousTransition:true,staleRejected:true,autoAdvance:true,lastLeaveCleared:true,rollbackParity:true}));
  }
 }finally{Date.now=previous;}
});
