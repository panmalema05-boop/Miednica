import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {handleRadioTelemetry} from '../src/routes/radio-telemetry.mjs';
import {RealtimeHub} from '../src/realtime/hub.mjs';
import {telemetryReporterSchema} from '../scripts/radio-telemetry-reporter-schema.mjs';
import {stagingHtml} from '../scripts/staging-profile.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const code=readFileSync(new URL('../public/js/radio-telemetry.js',import.meta.url),'utf8');
const schema=readFileSync(new URL('../migrations-realtime-a3b/0001_radio_telemetry_reporter.sql',import.meta.url),'utf8');
const origin='https://example.test',videoId='abcdefghijk',startedAt=123;
const post='/api/radio/plugin/track-progress',get='/api/radio/plugin/current-track';
const ids=i=>'test-reporter-'+String(i).padStart(4,'0');
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));};
function fixture(on,push){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE radio_state(id INTEGER PRIMARY KEY, video_id TEXT, started_at INTEGER, current_queue_id INTEGER); INSERT INTO radio_state VALUES(1,'abcdefghijk',123,1); CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,title TEXT); INSERT INTO radio_queue VALUES(1,'Test'); CREATE TABLE radio_plugin_track_progress(id INTEGER PRIMARY KEY CHECK(id=1),video_id TEXT NOT NULL,started_at INTEGER NOT NULL,duration REAL NOT NULL,current_time REAL NOT NULL,playing INTEGER NOT NULL,updated_at INTEGER NOT NULL)");
 if(on)db.exec(schema);
 const sockets=new Set(),m={posts:0,gets:0,sql:0,writes:0,pushes:0,frames:0,errors:0};
 const hub=new RealtimeHub({getWebSockets:()=>[...sockets]},{}),pending=[];
 const env={RADIO_TELEMETRY_SCHEMA_READY:'true',RADIO_TELEMETRY_REPORTER_READY:String(on),RADIO_TELEMETRY_WS_ENABLED:String(push),REALTIME_ENABLED:'true',REALTIME_HUB:{idFromName:()=>1,get:()=>({publishTelemetryLease(...args){m.pushes++;m.frames+=hub.publishTelemetryLease(...args);}})},DB:{prepare(sql){
  const stmt=db.prepare(sql);let params=[];
  return {bind(...args){params=args;return this;},first:async()=>{m.sql++;return stmt.get(...params)},run:async()=>{m.sql++;const r=stmt.run(...params);m.writes+=Number(r.changes);return {meta:{changes:Number(r.changes)}}}};
 }}};
 return {db,env,m,sockets,async send(path,options={}){
  if(path===post)m.posts++;else m.gets++;
  const url=new URL(path,origin),res=await handleRadioTelemetry(new Request(url,{...options,headers:{...options.headers,Origin:origin}}),env,url,{waitUntil(p){pending.push(p);}});
  if(!res.ok)m.errors++;
  return res;
 }};
}
function browser(f,index,on,push,clock){
 const reporterId=ids(index),track={video_id:videoId,started_at:startedAt};
 const ctx={window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:on,OSRS_TELEMETRY_WS_ENABLED:push},Date:{now:clock},AbortController,setTimeout,clearTimeout};vm.createContext(ctx);
 vm.runInContext(code+';globalThis.telemetry=OSRS_RADIO_TELEMETRY',ctx);
 const socket={send(raw){const message=JSON.parse(raw);assert.deepEqual(Object.keys(message),['version','type','videoId','startedAt','expiresAt']);ctx.telemetry.observeLease(message,track,clock());},close(){}};
 if(push)f.sockets.add(socket);
 return {reporterId,disconnect(){f.sockets.delete(socket);ctx.telemetry.clearLease();},reconnect(){if(push)f.sockets.add(socket);},report(sec,playing=true,enabled=true){ctx.telemetry.report({player:{getVideoData:()=>({video_id:videoId}),getDuration:()=>300,getCurrentTime:()=>sec,getPlayerState:()=>playing?1:2},track,playingState:()=>1,send:f.send,reporterId,enabled});}};
}
const row=f=>f.db.prepare('SELECT * FROM radio_plugin_track_progress WHERE id=1').get();
test('A3b candidate adds only reporter lease, websocket hints and dedicated profile; migration isolated',()=>{
 const a=read('wrangler.realtime-a3a.candidate.jsonc'),b=read('wrangler.realtime-a3b.candidate.jsonc'),root=read('wrangler.jsonc'),migration=read('wrangler.realtime-a3b-migration.jsonc');
 const expected=structuredClone(a);expected.vars.RADIO_TELEMETRY_REPORTER_READY='true';expected.vars.RADIO_TELEMETRY_WS_ENABLED='true';expected.build.command='node scripts/build-realtime-release.mjs radio-presence-reporter';
 assert.deepEqual(b,expected);assert.equal(root.vars.RADIO_TELEMETRY_REPORTER_READY,'false');assert.equal(root.vars.RADIO_TELEMETRY_WS_ENABLED,'false');
 assert.equal(migration.main,undefined);assert.equal(migration.d1_databases[0].migrations_dir,'migrations-realtime-a3b');assert.equal(migration.d1_databases[0].database_id,root.d1_databases[0].database_id);
 assert.equal(schema.trim(),telemetryReporterSchema+';');
 assert.deepEqual([...stagingHtml('<head></head>','radio-presence-reporter').matchAll(/window\.OSRS_([A-Z_]+)_ENABLED=true;/g)].map(x=>x[1]),['REALTIME_RADIO','REALTIME_CHAT','PRESENCE_WS','ADAPTIVE_TELEMETRY','TELEMETRY_FIVE_SECONDS','GLOBAL_TELEMETRY','TELEMETRY_WS']);
});
test('five sizes, 60 virtual seconds: HTTP, SQL, stable writes, actual hub fanout and plugin GET parity',async()=>{
 const realNow=Date.now;let time=1000000;Date.now=()=>time;
 try{
  for(const size of [1,10,25,50,100]){
   const results=[],steady=[];
   for(const on of [false,true]){
    const f=fixture(on,on),clients=Array.from({length:size},(_,i)=>browser(f,i,on,on,()=>time));
    try{
     for(let sec=0;sec<60;sec++){
      time=1000000+sec*1000;for(const c of clients)c.report(sec);await settle();
      const p=await (await f.send(get)).json();assert.deepEqual(Object.keys(p),['videoId','startedAt','title','duration','currentTime','playing','progressUpdatedAt']);assert.equal(p.videoId,videoId);assert.equal(p.playing,true);assert.ok(sec-p.currentTime>=0&&sec-p.currentTime<=4);
     }
     results.push({...f.m});assert.equal(f.m.errors,0);
     const first={...f.m};
     for(let sec=60;sec<120;sec++){
      time=1000000+sec*1000;for(const c of clients)c.report(sec);await settle();
      const p=await (await f.send(get)).json();assert.ok(sec-p.currentTime>=0&&sec-p.currentTime<=4);
     }
     steady.push(Object.fromEntries(Object.keys(f.m).map(k=>[k,f.m[k]-first[k]])));
     if(on&&size>1){
      const owner=row(f).reporter_id;
      const active=clients.filter(c=>c.reporterId!==owner);clients.find(c=>c.reporterId===owner).disconnect();
      for(let sec=120;sec<125;sec++){time=1000000+sec*1000;for(const c of active)c.report(sec);await settle();}
      assert.notEqual(row(f).reporter_id,owner);assert.equal(row(f).updated_at,1124000);
     }
    }finally{f.db.close();}
   }
   assert.deepEqual(results[0],{posts:size*12,gets:60,sql:size*12+60,writes:size*12,pushes:0,frames:0,errors:0});
   assert.deepEqual(results[1],{posts:size+11,gets:60,sql:2*(size-1)+12+60,writes:12,pushes:12,frames:12*size,errors:0});
   assert.deepEqual(steady[0],results[0]);assert.deepEqual(steady[1],{posts:12,gets:60,sql:72,writes:12,pushes:12,frames:12*size,errors:0});
   console.log('A3B_REPORTER_AUDIT '+JSON.stringify({size,before:results[0],after:results[1],steady:steady[1]}));
  }
 }finally{Date.now=realNow;}
});
test('missing WebSocket falls back to HTTP election; stale/legacy requests and flag rollback preserve contract',async()=>{
 const realNow=Date.now;let time=1000000;Date.now=()=>time;
 const f=fixture(true,false);
 try{
  const clients=[browser(f,0,true,false,()=>time),browser(f,1,true,false,()=>time)];
  for(let sec=0;sec<30;sec++){time=1000000+sec*1000;for(const c of clients)c.report(sec);await settle();}
  assert.equal(f.m.writes,6);assert.ok(f.m.posts>6&&f.m.posts<12);
  const old=row(f).reporter_id,standby=clients.find(c=>c.reporterId!==old);
  for(let sec=30;sec<45;sec++){time=1000000+sec*1000;standby.report(sec);await settle();}
  assert.equal(row(f).reporter_id,standby.reporterId);
  const payload=(over={})=>JSON.stringify({videoId,startedAt,duration:300,currentTime:45,playing:true,...over});
  // Legacy browser with no reporter header continues working.
  assert.deepEqual(await (await f.send(post,{method:'POST',body:payload()})).json(),{success:true});
  assert.equal(row(f).reporter_id,null);
  f.db.exec("UPDATE radio_state SET video_id='lmnopqrstuv',started_at=456;");
  const stale=await f.send(post,{method:'POST',headers:{'X-Radio-Telemetry-Reporter':standby.reporterId},body:payload()});
  assert.equal(stale.status,409);assert.deepEqual(await stale.json(),{success:false,stale:true});
  const fresh=await f.send(post,{method:'POST',headers:{'X-Radio-Telemetry-Reporter':standby.reporterId},body:payload({videoId:'lmnopqrstuv',startedAt:456,currentTime:0})});assert.equal(fresh.status,200);assert.equal(row(f).video_id,'lmnopqrstuv');
  // Roll back flags before removing optional column (local test only).
  f.env.RADIO_TELEMETRY_REPORTER_READY='false';f.env.RADIO_TELEMETRY_WS_ENABLED='false';
  f.db.exec('ALTER TABLE radio_plugin_track_progress DROP COLUMN reporter_id');
  const rollback=await f.send(post,{method:'POST',body:payload({videoId:'lmnopqrstuv',startedAt:456,currentTime:1})});assert.deepEqual(await rollback.json(),{success:true});
 }finally{f.db.close();Date.now=realNow;}
});
test('paused reporter releases ownership; live standby claims by the last valid hint expiry',async()=>{
 const realNow=Date.now;let time=1000000;Date.now=()=>time;
 const f=fixture(true,true);
 try{
  const clients=[browser(f,0,true,true,()=>time),browser(f,1,true,true,()=>time)];
  for(const c of clients)c.report(0);await settle();
  const owner=clients.find(c=>c.reporterId===row(f).reporter_id),other=clients.find(c=>c!==owner);
  time+=1000;owner.report(1,false,false);await settle();assert.equal(row(f).playing,0);
  assert.equal(f.m.pushes,1,'paused sample does not extend public hint');
  owner.disconnect();
  for(let sec=1;sec<=9;sec++){time=1000000+sec*1000;other.report(sec);await settle();}
  assert.equal(row(f).reporter_id,other.reporterId);assert.equal(row(f).playing,1);
 }finally{f.db.close();Date.now=realNow;}
});
