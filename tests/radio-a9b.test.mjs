import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {RealtimeHub} from '../src/realtime/hub.mjs';
import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';
import {handleRadioQueue} from '../src/routes/radio-queue.mjs';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';
import {readFileSync} from 'node:fs';
import {a9bIndexSchema,a9bIndexRollback} from '../scripts/radio-a9b-index-schema.mjs';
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
 CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT,created_at INTEGER);
 CREATE TABLE radio_plugin_nicks(token_hash TEXT PRIMARY KEY,nick TEXT);
 CREATE INDEX idx_radio_listeners_last_seen ON radio_listeners(last_seen);
 CREATE INDEX idx_radio_queue_status_id ON radio_queue(status,id);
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
const config=name=>JSON.parse(readFileSync(new URL('../wrangler.realtime-'+name+'.candidate.jsonc',import.meta.url),'utf8'));
const baseline=config('a8b'),candidate=config('a9b');
const sizes=[1,5,10,25,50,100];
function configure(f,on){
 Object.assign(f.env,baseline.vars);
 f.env.RADIO_EMPTY_STEADY_READY=String(on);
 f.env.RADIO_PRIVATE_VOTES_COMBINED=String(on);
}
function empty(f){
 f.db.exec("DELETE FROM radio_listeners; DELETE FROM radio_queue; DELETE FROM radio_skip_votes; DELETE FROM radio_queue_skip_votes; UPDATE radio_state SET video_id=NULL,current_queue_id=NULL,started_at=NULL; UPDATE radio_listener_status SET has_listeners=0; UPDATE radio_plugin_status SET listener_count=0;");
}
async function measure(f,fn){
 const a=f.metrics(),data=await fn();return {data,metrics:delta(a,f.metrics())};
}
async function readRaw(f,i,cookie=''){
 const u=new URL('https://example.test/api/radio?clientId='+id(i));
 const r=await handleRadioQueue(new Request(u,{headers:{Cookie:cookie}}),f.env,u,async()=>{});
 assert.equal(r.status,200);const {serverNow,...data}=await r.json();
 return {data,cache:r.headers.get('Cache-Control'),cookie:r.headers.get('Set-Cookie')};
}
test('candidate exact scope: A8b frontend/feature flags retained with isolated infrastructure only',()=>{
 const next=structuredClone(candidate);
 assert.equal(next.vars.RADIO_EMPTY_STEADY_READY,'true');assert.equal(next.vars.RADIO_PRIVATE_VOTES_COMBINED,'true');
 delete next.vars.RADIO_EMPTY_STEADY_READY;delete next.vars.RADIO_PRIVATE_VOTES_COMBINED;
 const flags=structuredClone(baseline.vars);
 delete flags.DISCORD_EVENTS_CHANNEL_ID;delete flags.DISCORD_GUILD_ID;
 assert.deepEqual(next.vars,flags);assert.deepEqual(next.build,baseline.build);
 assert.equal(next.name,'miednica-a9b-local');
 assert.equal(next.d1_databases[0].database_id,'00000000-0000-4000-8000-000000000009');
 assert.equal(next.ratelimits[0].namespace_id,'1009');assert.equal(next.workers_dev,false);
 assert.equal(next.preview_urls,false);assert.equal(next.secrets,undefined);
 assert.equal(next.keep_vars,undefined);
});
test('five scales: actual stable active/idle SQL, private fields and rollback equality',async()=>{
 for(const size of sizes){
  const f=fixture(size);
  const clients=Array.from({length:size},(_,i)=>i);
  const active=async()=>{const results=[];for(const i of clients)results.push(await readRaw(f,i));return results;};
  const idlePost=async()=>{const results=[];for(const i of clients)results.push(await post(f,i,false));return results;};
  try{
   configure(f,false);
   const before=await measure(f,active);
   configure(f,true);
   const after=await measure(f,active);
   configure(f,false);
   const rollback=await measure(f,active);
   assert.deepEqual(after.data,before.data);assert.deepEqual(rollback,before);
   assert.deepEqual(before.metrics,{statements:7*size,writes:0});
   assert.deepEqual(after.metrics,{statements:6*size,writes:0});
   for(const [i,row] of after.data.entries()){
    assert.equal(row.data.pairedNick,'Nick'+i);
    assert.equal(row.data.queue[0].skipVotedByMe,i%2===0?1:0);
    assert.equal(row.data.skipVotedByMe,i%2===0);
    assert.equal(row.cache,'no-store');assert.match(row.cookie,/HttpOnly/);
   }
   configure(f,true);
   const concurrent=await measure(f,()=>Promise.all(clients.map(i=>readRaw(f,i))));
   assert.deepEqual(concurrent.data,after.data);
   assert.deepEqual(concurrent.metrics,{statements:4*size+2,writes:0});
   const ws=await measure(f,async()=>{for(const i of clients){const s=socket();await f.hub.webSocketMessage(s,msg(i));assert.equal(s.messages.at(-1).count,size);}});
   assert.deepEqual(ws.metrics,{statements:3*size,writes:size});
   empty(f);
   configure(f,false);
   const idleBefore=await measure(f,active),postBefore=await measure(f,idlePost);
   configure(f,true);
   const idleAfter=await measure(f,active),postAfter=await measure(f,idlePost);
   configure(f,false);
   const idleRollback=await measure(f,active),postRollback=await measure(f,idlePost);
   assert.deepEqual(idleAfter.data,idleBefore.data);assert.deepEqual(idleRollback,idleBefore);
   assert.deepEqual(postAfter.data,postBefore.data);assert.deepEqual(postRollback,postBefore);
   assert.deepEqual(idleBefore.metrics,{statements:7*size,writes:0});assert.deepEqual(idleAfter.metrics,{statements:5*size,writes:0});
   assert.deepEqual(postBefore.metrics,{statements:6*size,writes:0});assert.deepEqual(postAfter.metrics,{statements:3*size,writes:0});
   assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM radio_plugin_events').get().n,0);
   console.log('A9B_SQL_AUDIT '+JSON.stringify({size,active:{before:before.metrics,after:after.metrics,concurrent:concurrent.metrics},activeWS:ws.metrics,idleGET:{before:idleBefore.metrics,after:idleAfter.metrics},idlePOST:{before:postBefore.metrics,after:postAfter.metrics},idleHourly:{before:780*size,after:480*size},rollback:true}));
  }finally{f.db.close();}
 }
});
test('actual final leave, expiry, drift, missing singleton and invalid WS are not skipped',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 const f=fixture(2);
 try{
  configure(f,true);
  assert.equal((await post(f,0,false)).count,1);
  assert.equal((await post(f,1,false)).count,0);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM radio_queue').get().n,0);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM radio_plugin_events').get().n,1);
  assert.equal(f.db.prepare('SELECT listener_count FROM radio_plugin_status').get().listener_count,0);
  assert.equal((await post(f,1,false)).count,0);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM radio_plugin_events').get().n,1);
  assert.equal((await post(f,0)).count,1);
  now+=45000;assert.equal((await get(f,0)).listenerCount,1);
  now++;const old=socket();await f.hub.webSocketMessage(old,msg(0));assert.equal(old.messages.at(-1).success,false);
  assert.equal((await post(f,1,false)).count,0);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM radio_plugin_events').get().n,2);
  f.db.exec('UPDATE radio_listener_status SET has_listeners=1; INSERT INTO radio_queue VALUES(8,\'queuedvideo\',\'Queued\',NULL,\'Name\',1,\'queued\',1)');
  const cleared=await get(f,1);assert.deepEqual(cleared.queue,[]);assert.equal(cleared.listenerCount,0);
  f.db.exec('DELETE FROM radio_listener_status');
  assert.equal((await get(f,1)).listenerCount,0);
  assert.equal(f.db.prepare('SELECT has_listeners FROM radio_listener_status').get().has_listeners,0);
 }finally{f.db.close();Date.now=realNow;}
});
test('vote merger preserves legacy fallback and cookie precedence; private wallet and public DO unchanged',async()=>{
 const f=fixture(2);
 try{
  // Cookie identity belongs to client 1, but votes use the request clientId
  // exactly as before. No change to identity semantics or authorization.
  configure(f,false);const before=await readRaw(f,0,'__Host-mennica_radio_client='+id(1));
  configure(f,true);const after=await readRaw(f,0,'__Host-mennica_radio_client='+id(1));
  assert.deepEqual(after,before);assert.equal(after.data.pairedNick,'Nick1');assert.equal(after.data.skipVotedByMe,true);
  const invalid=new URL('https://example.test/api/radio?clientId=%27%3B--');
  const r=await handleRadioQueue(new Request(invalid),f.env,invalid,async()=>{});
  assert.equal(r.status,200);const data=await r.json();assert.equal(data.skipVotedByMe,false);assert.equal(data.queue[0].skipVotedByMe,0);
  const publicOnly=await f.hub.readRadioPublic();assert.deepEqual(Object.keys(publicOnly).sort(),['queue','skipVotes','state']);assert.ok(!('skipVotedByMe' in publicOnly.queue[0]));
  const token='a'.repeat(64),{sha256}=await import('../src/auth.mjs'),hash=await sha256(token);
  f.db.exec('CREATE TABLE clue_skip_balances(token_hash TEXT PRIMARY KEY,balance INTEGER,hard_balance INTEGER,updated_at INTEGER)');
  f.db.prepare('INSERT INTO clue_skip_balances VALUES(?,?,?,?)').run(hash,3,7,0);
  configure(f,false);const beforeWallet=await readRaw(f,0,'__Host-clue_wallet='+token);
  configure(f,true);const afterWallet=await readRaw(f,0,'__Host-clue_wallet='+token);
  assert.deepEqual(afterWallet,beforeWallet);assert.equal(afterWallet.data.clueSkipBalance,10);
  // Force the snapshot RPC to fail so the existing individual query path
  // still returns the exact same response.
  f.env.RADIO_PUBLIC_COALESCE_ENABLED='false';assert.deepEqual(await readRaw(f,0),await (async()=>{f.env.RADIO_PUBLIC_COALESCE_ENABLED='true';return readRaw(f,0)})());
 }finally{f.db.close();}
});
test('optional indexes are idempotent and preserve result + tie order; plans and rollback use original indexes',()=>{
 const f=fixture(100);
 try{
  for(let i=3;i<5033;i++)f.db.prepare('INSERT INTO radio_queue VALUES(?,?,?,?,?,?,?,?)').run(i,'vid'+i,'Title',null,'Nick',i,i>=5003?'queued':'played',i>=5003?5034-i:null);
  f.db.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?,?)').run('pair999',id(99),f.db.prepare('SELECT created_at FROM radio_plugin_pairings WHERE token_hash=?').get('pair99').created_at);
  f.db.prepare('INSERT INTO radio_plugin_nicks VALUES(?,?)').run('pair999','Latest');
  const pair="SELECT n.nick FROM radio_plugin_pairings p LEFT JOIN radio_plugin_nicks n ON n.token_hash=p.token_hash WHERE p.client_id=? ORDER BY p.created_at DESC,p.token_hash DESC LIMIT 1";
  const queue="SELECT q.id FROM radio_queue q WHERE q.status='queued' AND NOT EXISTS(SELECT 1 FROM radio_banned_tracks b WHERE b.video_id=q.video_id) ORDER BY COALESCE(q.queue_position,q.id),q.id LIMIT 30";
  const plan=(q,...p)=>f.db.prepare('EXPLAIN QUERY PLAN '+q).all(...p).map(row=>row.detail).join('; ');
  const before={pair:plan(pair,id(99)),queue:plan(queue)},nick=f.db.prepare(pair).get(id(99)),order=f.db.prepare(queue).all();
  assert.equal(nick.nick,'Latest');
  for(let attempt=0;attempt<2;attempt++)for(const sql of a9bIndexSchema)f.db.exec(sql);
  const after={pair:plan(pair,id(99)),queue:plan(queue)};
  assert.match(before.pair,/SCAN p/);assert.match(after.pair,/idx_radio_pairing_client_latest_a9b/);
  assert.match(before.queue,/TEMP B-TREE/);assert.match(after.queue,/idx_radio_queue_order_a9b/);assert.doesNotMatch(after.queue,/TEMP B-TREE/);
  assert.deepEqual(f.db.prepare(pair).get(id(99)),nick);assert.deepEqual(f.db.prepare(queue).all(),order);
  for(const sql of a9bIndexRollback)f.db.exec(sql);
  assert.deepEqual({pair:plan(pair,id(99)),queue:plan(queue)},before);
  assert.deepEqual(f.db.prepare(pair).get(id(99)),nick);assert.deepEqual(f.db.prepare(queue).all(),order);
  console.log('A9B_INDEX_AUDIT '+JSON.stringify({before,after,rollback:true}));
 }finally{f.db.close();}
});
