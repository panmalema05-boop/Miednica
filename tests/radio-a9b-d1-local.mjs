// Real local Miniflare D1 binding (no account credentials or remote config).
// Run only after CI installs Wrangler's local runtime dependency.
import {getPlatformProxy} from 'wrangler';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleRadioQueue} from '../src/routes/radio-queue.mjs';
import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';
import {readPublicRadioSnapshot} from '../src/storage/radio-public-read.mjs';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';
import {a9bIndexSchema,a9bIndexRollback} from '../scripts/radio-a9b-index-schema.mjs';
const dir=mkdtempSync(join(tmpdir(),'mennica-a9b-d1-'));
const configPath=join(dir,'wrangler.jsonc');
writeFileSync(configPath,JSON.stringify({name:'miednica-a9b-d1-test',compatibility_date:'2026-12-01',workers_dev:false,d1_databases:[{binding:'DB',database_name:'a9b-disposable',database_id:'00000000-0000-4000-8000-000000000009'}]}));
let proxy;
try{
 proxy=await getPlatformProxy({configPath,persist:false});
 const db=proxy.env.DB;
 const sql=[
  'CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER)',
  'CREATE INDEX idx_radio_listeners_last_seen ON radio_listeners(last_seen)',
  'CREATE TABLE radio_plugin_status(id INTEGER PRIMARY KEY,listener_count INTEGER)',
  'CREATE TABLE radio_plugin_events(id INTEGER PRIMARY KEY,message TEXT,created_at INTEGER)',
  'CREATE TABLE radio_plugin_listener_events(id INTEGER PRIMARY KEY,message TEXT,created_at INTEGER)',
  'CREATE TABLE radio_listener_status(id INTEGER PRIMARY KEY,has_listeners INTEGER)',
  'CREATE TABLE radio_state(id INTEGER PRIMARY KEY,current_queue_id INTEGER,video_id TEXT,started_at INTEGER,updated_at INTEGER)',
  'CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,video_id TEXT,title TEXT,thumbnail_url TEXT,requested_by TEXT,created_at INTEGER,status TEXT,queue_position INTEGER)',
  'CREATE INDEX idx_radio_queue_status_id ON radio_queue(status,id)',
  'CREATE TABLE radio_queue_skip_votes(client_id TEXT,queue_id INTEGER,voted_at INTEGER,PRIMARY KEY(client_id,queue_id))',
  'CREATE TABLE radio_skip_votes(client_id TEXT NOT NULL,video_id TEXT NOT NULL,started_at INTEGER NOT NULL,voted_at INTEGER NOT NULL,PRIMARY KEY(client_id,video_id,started_at))',
  'CREATE INDEX idx_radio_queue_skip_votes_queue ON radio_queue_skip_votes(queue_id)',
  'CREATE INDEX idx_radio_skip_votes_track ON radio_skip_votes(video_id,started_at)',
  'CREATE TABLE radio_banned_tracks(video_id TEXT PRIMARY KEY)',
  'CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT,created_at INTEGER)',
  'CREATE TABLE radio_plugin_nicks(token_hash TEXT PRIMARY KEY,nick TEXT)',
  'INSERT INTO radio_listener_status VALUES(1,1)',
  'INSERT INTO radio_plugin_status VALUES(1,1)',
  "INSERT INTO radio_state VALUES(1,1,'abcdefghijk',123,123)",
  "INSERT INTO radio_queue VALUES(1,'abcdefghijk','Playing',NULL,'Public',123,'playing',1),(2,'lmnopqrstuv','Queued',NULL,'Public',124,'queued',2)",
  "INSERT INTO radio_queue_skip_votes VALUES('test-client-0001',2,1)",
  "INSERT INTO radio_skip_votes VALUES('test-client-0001','abcdefghijk',123,1)",
  "INSERT INTO radio_listeners VALUES('test-client-0001',"+Date.now()+")",
  "INSERT INTO radio_plugin_pairings VALUES('pair1','test-client-0001',1)",
  "INSERT INTO radio_plugin_nicks VALUES('pair1','Nick1')",
  ...exactListenerCountSchema,
 ];
 await db.batch(sql.map(q=>db.prepare(q)));
 // Populate synthetic pairing history to demonstrate the covering index.
 for(let start=0;start<100;start+=25)await db.batch(Array.from({length:25},(_,j)=>db.prepare("INSERT INTO radio_plugin_pairings VALUES(?,?,?)").bind('history'+(start+j),'history-client-'+(start+j),start+j)));
 let totals;
 const record=r=>{assert.ok(Number.isFinite(r.meta.rows_read)&&Number.isFinite(r.meta.rows_written));totals.read+=r.meta.rows_read;totals.written+=r.meta.rows_written;totals.sql++;return r;};
 function wrap(stmt){return {stmt,bind(...args){return wrap(stmt.bind(...args));},async run(){return record(await stmt.run())},async all(){return record(await stmt.all())},async first(){return (await this.all()).results[0]??null}}}
 const measured={prepare:q=>wrap(db.prepare(q)),batch:async items=>(await db.batch(items.map(i=>i.stmt))).map(record)};
 const baseline=JSON.parse(readFileSync(new URL('../wrangler.realtime-a8b.candidate.jsonc',import.meta.url))).vars;
 const env={...baseline,DB:measured,REALTIME_HUB:{idFromName:()=>1,get:()=>({readRadioPublic:()=>readPublicRadioSnapshot(measured,true)})}};
 const url=new URL('https://example.test/api/radio?clientId=test-client-0001'),presence=new URL('https://example.test/api/radio/listeners');
 async function run(on,kind){
  totals={read:0,written:0,sql:0};env.RADIO_EMPTY_STEADY_READY=String(on);env.RADIO_PRIVATE_VOTES_COMBINED=String(on);
  const r=kind==='get'?await handleRadioQueue(new Request(url),env,url,async()=>{}):await handleRadioListeners(new Request(presence,{method:'POST',body:JSON.stringify({clientId:'test-client-0001',enabled:false})}),env,presence);
  assert.equal(r.status,200);const {serverNow,...data}=await r.json();return {data,metrics:{...totals}};
 }
 const before=await run(false,'get'),after=await run(true,'get');
 assert.deepEqual(after.data,before.data);assert.equal(before.metrics.sql,7);assert.equal(after.metrics.sql,6);
 assert.equal(after.data.skipVotedByMe,true);assert.equal(after.data.queue[0].skipVotedByMe,1);
 await db.batch(a9bIndexSchema.map(q=>db.prepare(q)));
 const indexed=await run(true,'get');
 assert.deepEqual(indexed.data,after.data);
 await db.batch(a9bIndexRollback.map(q=>db.prepare(q)));
 const rollback=await run(false,'get');assert.deepEqual(rollback.data,before.data);assert.equal(rollback.metrics.sql,before.metrics.sql);
 await db.batch(["DELETE FROM radio_listeners","DELETE FROM radio_queue","DELETE FROM radio_skip_votes","DELETE FROM radio_queue_skip_votes","UPDATE radio_state SET video_id=NULL,current_queue_id=NULL,started_at=NULL","UPDATE radio_listener_status SET has_listeners=0","UPDATE radio_plugin_status SET listener_count=0"].map(q=>db.prepare(q)));
 const idleBefore=await run(false,'get'),idleAfter=await run(true,'get'),postBefore=await run(false,'post'),postAfter=await run(true,'post');
 assert.deepEqual(idleBefore.data,idleAfter.data);assert.deepEqual(postBefore.data,postAfter.data);
 assert.equal(idleBefore.metrics.sql,7);assert.equal(idleAfter.metrics.sql,5);assert.equal(postBefore.metrics.sql,6);assert.equal(postAfter.metrics.sql,3);
 console.log('A9B_LOCAL_D1_META '+JSON.stringify({active:{before:before.metrics,after:after.metrics,indexed:indexed.metrics,rollback:rollback.metrics},idleGET:{before:idleBefore.metrics,after:idleAfter.metrics},idlePOST:{before:postBefore.metrics,after:postAfter.metrics}}));
}finally{await proxy?.dispose();rmSync(dir,{recursive:true,force:true});}
