import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';
const helper=vm.runInNewContext(readFileSync(new URL('../public/js/radio-presence.js',import.meta.url),'utf8')+'\nOSRS_RADIO_PRESENCE');
test('resume hint only for recent acknowledged session, not explicit start or expired session',()=>{
 const base={enabled:true,explicit:false,lastConfirmedAt:1000,now:61000};
 assert.equal(helper.canResume(base),true);
 for(const patch of [{enabled:false},{explicit:true},{lastConfirmedAt:null},{now:999},{now:181001}])assert.equal(helper.canResume({...base,...patch}),false);
});
function fixture(exact){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../migrations/0001_radio_heartbeat_schema.sql',import.meta.url),'utf8'));
 db.exec('CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL); CREATE TABLE radio_queue(id INTEGER PRIMARY KEY); CREATE TABLE radio_state(id INTEGER PRIMARY KEY,current_queue_id INTEGER,video_id TEXT,started_at INTEGER,updated_at INTEGER);');
 if(exact)for(const sql of exactListenerCountSchema)db.exec(sql);
 const DB={prepare(sql){
  let args=[];const op=()=>db.prepare(sql);
  return {sql,bind(...v){args=v;return this;},async run(){return {meta:op().run(...args)};},async first(){return op().get(...args)??null;},async all(){return {results:op().all(...args)};}};
 },async batch(statements){db.exec('BEGIN');try{const results=[];for(const s of statements)results.push(/^SELECT\b/i.test(s.sql)?await s.all():await s.run());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
 return {db,env:{DB,RADIO_HEARTBEAT_SCHEMA_READY:'true',RADIO_EXACT_COUNT_SCHEMA_READY:String(exact),RADIO_PRESENCE_STEADY_READY:String(exact)}};
}
for(const exact of [false,true])test('background expiry and resume, explicit rejoin and legacy announcements (exact='+exact+')',async t=>{
 const f=fixture(exact);t.after(()=>f.db.close());
 const original=Date.now;let time=1000000;Date.now=()=>time;t.after(()=>{Date.now=original;});
 const url=new URL('https://example.test/api/radio/listeners'),one='listener-first-123',two='listener-second-123';
 const eventCount=()=>f.db.prepare('SELECT COUNT(*) AS count FROM radio_plugin_listener_events').get().count;
 const pluginCount=()=>f.db.prepare('SELECT listener_count FROM radio_plugin_status WHERE id=1').get().listener_count;
 async function call(clientId,enabled,resume){
  const res=await handleRadioListeners(new Request(url,{method:'POST',body:JSON.stringify({clientId,enabled,...(resume===undefined?{}:{resume})})}),f.env,url);
  assert.equal(res.status,200,await res.clone().text());return (await res.json()).count;
 }
 assert.equal(await call(one,true),1);assert.equal(await call(two,true),2);assert.equal(eventCount(),2);
 time+=60000;
 // First listener has continued playing; refresh it before cleanup expires second.
 assert.equal(await call(one,true),1);assert.equal(pluginCount(),1);
 assert.equal(await call(two,true,true),2);assert.equal(pluginCount(),2);assert.equal(eventCount(),2);
 assert.equal(await call(two,false),1);assert.equal(await call(two,true),2);assert.equal(eventCount(),3);
 // Legacy clients retain normal messages on automatic rejoin.
 time+=60000;assert.equal(await call(one,true),1);assert.equal(await call(two,true),2);assert.equal(eventCount(),4);
 if(exact)assert.equal(f.db.prepare('SELECT count FROM radio_listener_exact_count WHERE id=1').get().count,2);
});
