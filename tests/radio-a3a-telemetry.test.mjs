import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {handleRadioTelemetry} from '../src/routes/radio-telemetry.mjs';
import {stagingHtml} from '../scripts/staging-profile.mjs';

const origin='https://example.test',videoId='abcdefghijk',startedAt=123;
const postPath='/api/radio/plugin/track-progress',getPath='/api/radio/plugin/current-track';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
const code=readFileSync(new URL('../public/js/radio-telemetry.js',import.meta.url),'utf8');
const settle=async()=>{for(let i=0;i<4;i++)await new Promise(r=>setImmediate(r));};
function fixture(ready){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE radio_state(id INTEGER PRIMARY KEY, video_id TEXT, started_at INTEGER, current_queue_id INTEGER); INSERT INTO radio_state VALUES(1,'abcdefghijk',123,1); CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,title TEXT); INSERT INTO radio_queue VALUES(1,'Test'); CREATE TABLE radio_plugin_track_progress(id INTEGER PRIMARY KEY CHECK(id=1),video_id TEXT NOT NULL,started_at INTEGER NOT NULL,duration REAL NOT NULL,current_time REAL NOT NULL,playing INTEGER NOT NULL,updated_at INTEGER NOT NULL)");
 const metrics={posts:0,gets:0,statements:0,writes:0,errors:0};
 const env={RADIO_TELEMETRY_SCHEMA_READY:String(ready),RADIO_TELEMETRY_REPORTER_READY:'false',DB:{prepare(sql){
  let params=[];const stmt=db.prepare(sql);
  return {bind(...args){params=args;return this;},first:async()=>{metrics.statements++;return stmt.get(...params)},run:async()=>{metrics.statements++;const result=stmt.run(...params);if(/^INSERT/i.test(sql))metrics.writes+=Number(result.changes);return {meta:{changes:Number(result.changes)}}}};
 }}};
 return {db,env,metrics,async send(path,options={}){
  if(path===postPath)metrics.posts++;else metrics.gets++;
  const url=new URL(path,origin),res=await handleRadioTelemetry(new Request(url,{...options,headers:{...options.headers,Origin:origin}}),env,url);
  if(!res.ok)metrics.errors++;
  return res;
 }};
}
function browser(f,adaptive,clock){
 const ctx={window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:adaptive,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:adaptive},Date:{now:clock},AbortController,setTimeout,clearTimeout};
 vm.createContext(ctx);vm.runInContext(code+';globalThis.telemetry=OSRS_RADIO_TELEMETRY',ctx);
 return {report(currentTime,playing=true){ctx.telemetry.report({player:{getVideoData:()=>({video_id:videoId}),getDuration:()=>300,getCurrentTime:()=>currentTime,getPlayerState:()=>playing?1:2},track:{video_id:videoId,started_at:startedAt},playingState:()=>1,send:f.send,enabled:true});}};
}
const body=(override={})=>JSON.stringify({videoId,startedAt,duration:300,currentTime:20,playing:true,...override});
test('candidate activates only adaptive progress and already-provisioned schema; no reporter lease, production config unchanged',()=>{
 const base=read('wrangler.jsonc'),candidate=read('wrangler.realtime-a3a.candidate.jsonc');
 assert.equal(base.vars.RADIO_TELEMETRY_SCHEMA_READY,'false');
 assert.equal(base.vars.RADIO_TELEMETRY_REPORTER_READY,'false');
 assert.equal(base.vars.RADIO_TELEMETRY_WS_ENABLED,'false');
 const expected=structuredClone(base);expected.vars.RADIO_TELEMETRY_SCHEMA_READY='true';expected.build.command='node scripts/build-realtime-release.mjs radio-presence-telemetry';
 assert.deepEqual(candidate,expected);
 const html=stagingHtml('<html><head></head></html>','radio-presence-telemetry');
 assert.deepEqual([...html.matchAll(/window\.OSRS_([A-Z_]+)_ENABLED=true;/g)].map(m=>m[1]),['REALTIME_RADIO','REALTIME_CHAT','PRESENCE_WS','ADAPTIVE_TELEMETRY','TELEMETRY_FIVE_SECONDS']);
});
test('actual browser scheduler + SQLite route: 60 virtual seconds, 1/10/25/50/100 listeners, one plugin poll/sec',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,10,25,50,100]){
   const rows=[];
   for(const adaptive of [false,true]){
    const f=fixture(adaptive),clients=Array.from({length:size},()=>browser(f,adaptive,()=>now));
    try{
     for(let sec=0;sec<60;sec++){
      now=1000000+sec*1000;
      for(const c of clients)c.report(sec);
      await settle();
      const snap=await (await f.send(getPath)).json();
      assert.deepEqual(Object.keys(snap),['videoId','startedAt','title','duration','currentTime','playing','progressUpdatedAt']);
      assert.equal(snap.videoId,videoId);assert.equal(snap.startedAt,startedAt);assert.equal(snap.title,'Test');assert.equal(snap.playing,true);
      assert.ok(sec-snap.currentTime>=0&&sec-snap.currentTime<=(adaptive?4:0),'progress sample age');
     }
     rows.push({...f.metrics});
     // pause / seek must send immediately even within active throttle window.
     now=1059500;clients[0].report(59,false);await settle();
     assert.equal((await (await f.send(getPath)).json()).playing,false);
     now=1059600;clients[0].report(10,true);await settle();
     assert.equal((await (await f.send(getPath)).json()).currentTime,10);
    }finally{f.db.close();}
   }
   assert.deepEqual(rows[0],{posts:60*size,gets:60,statements:180*size+120,writes:60*size,errors:0});
   assert.deepEqual(rows[1],{posts:12*size,gets:60,statements:12*size+60,writes:12*size,errors:0});
   console.log('A3A_TELEMETRY_AUDIT '+JSON.stringify({size,before:rows[0],after:rows[1]}));
  }
 }finally{Date.now=realNow;}
});
test('atomic SQL rejects stale track and keeps response contract; flags off remain supported',async()=>{
 const f=fixture(true);
 try{
  const req=overrides=>f.send(postPath,{method:'POST',body:body(overrides)});
  assert.deepEqual(await (await req({})).json(),{success:true});
  f.db.exec("UPDATE radio_state SET video_id='lmnopqrstuv',started_at=456;");
  const stale=await req({});assert.equal(stale.status,409);assert.deepEqual(await stale.json(),{success:false,stale:true});
  const newTrack=await req({videoId:'lmnopqrstuv',startedAt:456,currentTime:1});assert.equal(newTrack.status,200);
  assert.equal(f.db.prepare('SELECT video_id FROM radio_plugin_track_progress').get().video_id,'lmnopqrstuv');
  const malformed=await req({duration:-1});assert.equal(malformed.status,400);
  const url=new URL(postPath,origin);
  const foreign=await handleRadioTelemetry(new Request(url,{method:'POST',headers:{Origin:'https://other.test'},body:body()}),f.env,url);
  assert.equal(foreign.status,403);
  f.env.RADIO_TELEMETRY_SCHEMA_READY='false';
  assert.deepEqual(await (await req({videoId:'lmnopqrstuv',startedAt:456,currentTime:2})).json(),{success:true});
 }finally{f.db.close();}
});
