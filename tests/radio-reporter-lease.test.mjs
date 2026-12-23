import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {RealtimeHub} from '../src/realtime/hub.mjs';
import {handleRadioTelemetry} from '../src/routes/radio-telemetry.mjs';
import {telemetryReporterSchema,telemetryReporterRollback} from '../scripts/radio-telemetry-reporter-schema.mjs';

const videoId='abcdefghijk',startedAt=123,url=new URL('https://example.test/api/radio/plugin/track-progress');
function fixture(on,push=false){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE radio_state(id INTEGER PRIMARY KEY, video_id TEXT, started_at INTEGER, current_queue_id INTEGER); INSERT INTO radio_state VALUES(1,'abcdefghijk',123,1); CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,title TEXT); INSERT INTO radio_queue VALUES(1,'Test'); CREATE TABLE radio_plugin_track_progress(id INTEGER PRIMARY KEY,video_id TEXT,started_at INTEGER,duration REAL,current_time REAL,playing INTEGER,updated_at INTEGER)");
 db.exec(telemetryReporterSchema);
 let writes=0,requests=0,publishes=0,sqlReads=0,sqlRuns=0;
 const listeners=[],pending=[];
 const hub=new RealtimeHub({getWebSockets:()=>listeners.map(receive=>({send(message){receive(JSON.parse(message));},close(){}}))},{});
 const env={RADIO_TELEMETRY_WS_ENABLED:String(push),REALTIME_ENABLED:String(push),REALTIME_HUB:{idFromName:()=>1,get:()=>({publishTelemetryLease(...args){publishes++;return hub.publishTelemetryLease(...args);}})},RADIO_TELEMETRY_SCHEMA_READY:'true',RADIO_TELEMETRY_REPORTER_READY:String(on),DB:{prepare(sql){
  const stmt=db.prepare(sql);let params=[];
  return {bind(...args){params=args;return this;},first:async()=>{sqlReads++;return stmt.get(...params);},run:async()=>{sqlRuns++;const result=stmt.run(...params);writes+=Number(result.changes);return {meta:{changes:Number(result.changes)}};}};
 }}};
 return {db,env,listeners,metrics:()=>({writes,requests}),publishes:()=>publishes,sqlMetrics:()=>({sqlReads,sqlRuns}),async send(path,options){
  requests++;
  return handleRadioTelemetry(new Request(new URL(path,url),{...options,headers:{...options.headers,Origin:url.origin}}),env,new URL(path,url),{waitUntil(p){pending.push(p);}});
 }};
}
const browserCode=readFileSync(new URL('../public/js/radio-telemetry.js',import.meta.url),'utf8');
function browser(f,index,on,clock,push=false){
 const reporterId='test-reporter-'+String(index).padStart(4,'0'),ctx={window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:on,OSRS_TELEMETRY_WS_ENABLED:push},Date:{now:clock},AbortController,setTimeout,clearTimeout};
 vm.createContext(ctx);
 vm.runInContext(browserCode+';globalThis.telemetry=OSRS_RADIO_TELEMETRY',ctx);
 const track={video_id:videoId,started_at:startedAt};
 const receive=m=>ctx.telemetry.observeLease(m,track,clock());if(push)f.listeners.push(receive);
 return {receive,reconnect(){if(push&&!f.listeners.includes(receive))f.listeners.push(receive);},disconnect(){const i=f.listeners.indexOf(receive);if(i>=0)f.listeners.splice(i,1);ctx.telemetry.clearLease();},report(playing=true,enabled=true){ctx.telemetry.report({player:{getVideoData:()=>({video_id:videoId}),getDuration:()=>300,getCurrentTime:()=>clock()/1000-1000,getPlayerState:()=>playing?1:2},track,playingState:()=>1,send:f.send,reporterId,enabled});}};
}
const settle=()=>new Promise(r=>setImmediate(r));
test('actual telemetry SQL and actual browser code, six sizes, stable 30 seconds; lease expiry and legacy rollback',async()=>{
 const realNow=Date.now;
 let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,5,10,25,50,100]){
   const results=[];
   for(const on of [false,true]){
    const f=fixture(on),clients=Array.from({length:size},(_,i)=>browser(f,i,on,()=>now));
    now=1000000;
    for(let second=0;second<30;second++){
     now=1000000+second*1000;
     for(const c of clients)c.report();
     // Response clone/body parsing and promise chains must settle.
     for(let i=0;i<4;i++)await settle();
    }
    const metric=f.metrics();results.push(metric);
    const row=f.db.prepare('SELECT * FROM radio_plugin_track_progress').get();
    assert.equal(row.playing,1);assert.equal(row.updated_at,on?1015000:1027000);
    if(on&&size>1){
     const owner=row.reporter_id;
     now+=23000;
     const c=clients[owner.endsWith('0000')?1:0];
     c.report();for(let i=0;i<4;i++)await settle();
     const next=f.db.prepare('SELECT * FROM radio_plugin_track_progress').get();
     assert.notEqual(next.reporter_id,owner);assert.equal(next.updated_at,now);
    }
    f.env.RADIO_TELEMETRY_REPORTER_READY='false';
    f.db.exec(telemetryReporterRollback);
    const res=await f.send(url.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({videoId,startedAt,duration:300,currentTime:30,playing:true})});
    assert.deepEqual(await res.json(),{success:true});
    const get=new URL('/api/radio/plugin/current-track',url);
    const snapshot=await handleRadioTelemetry(new Request(get),f.env,get);
    assert.deepEqual(Object.keys(await snapshot.json()),['videoId','startedAt','title','duration','currentTime','playing','progressUpdatedAt']);
    f.db.close();
   }
   assert.equal(results[0].writes,size*10);
   assert.equal(results[0].requests,size*10);
   assert.equal(results[1].writes,2);
   assert.ok(results[1].requests<=2+(size-1)*2);
   console.log('RADIO_REPORTER_LOAD '+JSON.stringify({size,before:results[0],after:results[1]}));
  }
 }finally{Date.now=realNow;}
});

test('server confirmed websocket hints reduce standby HTTP, expire and fall back at six sizes',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,5,10,25,50,100]){
   const rows=[];
   for(const push of [false,true]){
    const f=fixture(true,push),clients=Array.from({length:size},(_,i)=>browser(f,i,true,()=>now,push));
    now=1000000;
    for(let second=0;second<30;second++){
     now=1000000+second*1000;
     for(const c of clients)c.report();
     for(let i=0;i<4;i++)await settle();
    }
    const metric={...f.metrics(),pushes:f.publishes()};rows.push(metric);
    assert.equal(metric.writes,2);
    if(push){
     assert.equal(metric.pushes,2);
     assert.ok(metric.requests<=size+1);
     if(size>1){
      const owner=f.db.prepare('SELECT reporter_id FROM radio_plugin_track_progress').get().reporter_id;
      const standby=clients[owner.endsWith('0000')?1:0];
      // lost owner: valid hints must expire even if socket remains open.
      now+=23000;standby.report();for(let i=0;i<4;i++)await settle();
      assert.notEqual(f.db.prepare('SELECT reporter_id FROM radio_plugin_track_progress').get().reporter_id,owner);
      // disconnected transport: HTTP lease still works without hints.
      const disconnected=clients[owner.endsWith('0000')?0:1];
      disconnected.disconnect();now+=23000;disconnected.report();for(let i=0;i<4;i++)await settle();
      assert.equal(f.db.prepare('SELECT reporter_id FROM radio_plugin_track_progress').get().reporter_id,owner);
     }
    }
    f.db.close();
   }
   console.log('RADIO_WS_REPORTER_LOAD '+JSON.stringify({size,before:rows[0],after:rows[1]}));
  }
 }finally{Date.now=realNow;}
});

test('R29b five-minute active playback: real browser telemetry, SQL and push at six scales',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,5,10,25,50,100]){
   const f=fixture(true,true),clients=Array.from({length:size},(_,i)=>browser(f,i,true,()=>now,true));
   const windows=[];let previous=0;
   try{
    for(let second=0;second<300;second++){
     now=1000000+second*1000;
     for(const c of clients)c.report();
     for(let i=0;i<4;i++)await settle();
     if(second%60===59){const current=f.metrics().requests;windows.push(current-previous);previous=current;}
    }
    const metric=f.metrics();
    assert.equal(metric.writes,20);
    assert.equal(f.publishes(),20);
    assert.ok(windows[0]<=size+3);
    assert.ok(windows.slice(1).every(n=>n<=4));
    console.log('R29_ACTIVE_5MIN '+JSON.stringify({size,windows,...metric,peak:Math.max(...windows),steadyPeak:Math.max(...windows.slice(1))}));
   }finally{f.db.close();}
  }
 }finally{Date.now=realNow;}
});

test('R54 telemetry load during websocket loss at six scales',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,5,10,25,50,100]){
   now=1000000;
   const f=fixture(true,true),clients=Array.from({length:size},(_,i)=>browser(f,i,true,()=>now,true));
   const windows=[];let previous=0;
   try{
    for(let second=0;second<180;second++){
     now=1000000+second*1000;
     if(second===60)for(const c of clients)c.disconnect();
     for(const c of clients)c.report();
     for(let i=0;i<4;i++)await settle();
     if(second%60===59){const current=f.metrics().requests;windows.push(current-previous);previous=current;}
    }
    const metric=f.metrics();
    assert.equal(metric.writes,12);
    assert.ok(windows[0]<=size+3);
    assert.ok(windows.slice(1).every(n=>n<=4+3*(size-1)),JSON.stringify(windows));
    console.log('R54_WS_LOSS '+JSON.stringify({size,windows,...metric}));
   }finally{f.db.close();}
  }
 }finally{Date.now=realNow;}
});

test('R54b standby takes over after owner disappears without websocket',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 const f=fixture(true,false);
 try{
  const owner=browser(f,0,true,()=>now),standby=browser(f,1,true,()=>now);
  let takeover=null;
  for(let second=0;second<60;second++){
   now=1000000+second*1000;
   if(second<=15)owner.report();
   standby.report();for(let i=0;i<4;i++)await settle();
   const row=f.db.prepare('SELECT reporter_id FROM radio_plugin_track_progress').get();
   if(row?.reporter_id.endsWith('0001')){takeover=second;break;}
  }
  assert.ok(takeover!==null&&takeover>=37&&takeover<=59,String(takeover));
  console.log('R54_FAILOVER '+JSON.stringify({takeover,secondsSinceLastOwner:takeover-15,...f.metrics()}));
 }finally{f.db.close();Date.now=realNow;}
});

test('R59c telemetry recovery after simultaneous socket outage at six scales',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,5,10,25,50,100]){
   now=1000000;
   const f=fixture(true,true),clients=Array.from({length:size},(_,i)=>browser(f,i,true,()=>now,true));
   const windows=[];let previous=0;
   try{
    for(let second=0;second<300;second++){
     now=1000000+second*1000;
     if(second===60)for(const c of clients)c.disconnect();
     if(second===120)for(const c of clients)c.reconnect();
     for(const c of clients)c.report();
     for(let i=0;i<4;i++)await settle();
     if(second%60===59){const current=f.metrics().requests;windows.push(current-previous);previous=current;}
    }
    assert.equal(f.metrics().writes,20);
    assert.ok(windows[1]<=4+3*(size-1));
    assert.ok(windows.slice(3).every(n=>n<=4),JSON.stringify(windows));
    console.log('R59_RECOVERY_LOAD '+JSON.stringify({size,windows,...f.metrics(),...f.sqlMetrics()}));
   }finally{f.db.close();}
  }
 }finally{Date.now=realNow;}
});

test('R60 stale track cannot overwrite active reporter during outage',async()=>{
 const f=fixture(true,false);
 const realNow=Date.now;Date.now=()=>1000000;
 try{
  const owner=browser(f,0,true,()=>1000000);owner.report();
  for(let i=0;i<4;i++)await settle();
  const before=f.db.prepare('SELECT * FROM radio_plugin_track_progress').get();
  const res=await f.send(url.pathname,{method:'POST',headers:{'Content-Type':'application/json','X-Radio-Telemetry-Reporter':'test-reporter-0001'},body:JSON.stringify({videoId,startedAt:startedAt-1,duration:300,currentTime:1,playing:true})});
  assert.equal(res.status,409);
  assert.deepEqual(f.db.prepare('SELECT * FROM radio_plugin_track_progress').get(),before);
  assert.equal(f.metrics().writes,1);
 }finally{Date.now=realNow;f.db.close();}
});

test('R60c optional read-first standby preserves lease and stale rejection',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 const f=fixture(true,false);f.env.RADIO_TELEMETRY_STANDBY_READ_FIRST='true';
 try{
  const owner=browser(f,0,true,()=>now),standby=browser(f,1,true,()=>now);
  owner.report();for(let i=0;i<4;i++)await settle();
  standby.report();for(let i=0;i<4;i++)await settle();
  assert.deepEqual(f.sqlMetrics(),{sqlReads:2,sqlRuns:1});
  assert.equal(f.metrics().writes,1);
  now+=23000;standby.report();for(let i=0;i<4;i++)await settle();
  assert.equal(f.metrics().writes,2);
  assert.equal(f.db.prepare('SELECT reporter_id FROM radio_plugin_track_progress').get().reporter_id,'test-reporter-0001');
 }finally{Date.now=realNow;f.db.close();}
});

test('R60e compare optional SQL path during five-minute recovery at six scales',async()=>{
 const realNow=Date.now;let now=1000000;Date.now=()=>now;
 try{
  for(const size of [1,5,10,25,50,100]){
   const rows=[];
   for(const readFirst of [false,true]){
    now=1000000;
    const f=fixture(true,true);f.env.RADIO_TELEMETRY_STANDBY_READ_FIRST=String(readFirst);
    const clients=Array.from({length:size},(_,i)=>browser(f,i,true,()=>now,true));
    try{
     for(let second=0;second<300;second++){
      now=1000000+second*1000;
      if(second===60)for(const c of clients)c.disconnect();
      if(second===120)for(const c of clients)c.reconnect();
      for(const c of clients)c.report();
      for(let i=0;i<4;i++)await settle();
     }
     rows.push({...f.metrics(),...f.sqlMetrics()});
     assert.equal(f.metrics().writes,20);
    }finally{f.db.close();}
   }
   assert.equal(rows[0].requests,rows[1].requests);
   // Simultaneous initial claims can all read before the first atomic write.
   assert.ok(rows[1].sqlRuns>=20 && rows[1].sqlRuns<=20+size-1,JSON.stringify(rows));
   assert.ok(rows[1].sqlRuns<=rows[0].sqlRuns);
   console.log('R60_SQL_COMPARE '+JSON.stringify({size,baseline:rows[0],candidate:rows[1]}));
  }
 }finally{Date.now=realNow;}
});
