import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleRadioPairing} from '../src/routes/radio-pairing.mjs';
import {handleRadioSkip} from '../src/routes/radio-skip.mjs';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';
import {sha256} from '../src/auth.mjs';

const token=i=>'plugin-a4-token-'+String(i).padStart(28,'0');
const id=i=>'listener-a4-'+String(i).padStart(6,'0');
const nick=i=>'Nick'+i;
const track={videoId:'abcdefghijk',startedAt:123};
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
async function fixture(size){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL);
 CREATE TABLE radio_plugin_nicks(token_hash TEXT PRIMARY KEY,nick TEXT NOT NULL);
 CREATE TABLE radio_plugin_revocations(token_hash TEXT PRIMARY KEY,revoked_at INTEGER NOT NULL);
 CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL);
 CREATE INDEX idx_radio_listeners_last_seen ON radio_listeners(last_seen);
 CREATE TABLE radio_state(id INTEGER PRIMARY KEY,current_queue_id INTEGER,video_id TEXT,started_at INTEGER,updated_at INTEGER);
 CREATE TABLE radio_skip_votes(client_id TEXT NOT NULL,video_id TEXT NOT NULL,started_at INTEGER NOT NULL,voted_at INTEGER NOT NULL,PRIMARY KEY(client_id,video_id,started_at));
 CREATE INDEX idx_radio_skip_votes_track ON radio_skip_votes(video_id,started_at);
 INSERT INTO radio_state VALUES(1,1,'abcdefghijk',123,123);`);
 for(let i=0;i<size;i++){
  const hash=await sha256(token(i));
  db.prepare('INSERT INTO radio_plugin_pairings VALUES(?,?,?)').run(hash,id(i),Date.now());
  db.prepare('INSERT INTO radio_plugin_nicks VALUES(?,?)').run(hash,nick(i));
  db.prepare('INSERT INTO radio_listeners VALUES(?,?)').run(id(i),Date.now());
  if(i%2===0)db.prepare('INSERT INTO radio_skip_votes VALUES(?,?,?,?)').run(id(i),track.videoId,track.startedAt,Date.now());
 }
 for(const sql of exactListenerCountSchema)db.exec(sql);
 const m={sql:0,writes:0,roundtrips:0,http:0};let batching=false;
 const DB={
  prepare(sql){
   const stmt=db.prepare(sql);let params=[];
   const bump=()=>{m.sql++;if(!batching)m.roundtrips++;};
   return {read:/^SELECT/i.test(sql),bind(...v){params=v;return this;},
    async first(){bump();return stmt.get(...params)||null;},
    async all(){bump();return {results:stmt.all(...params)};},
    async run(){bump();const x=stmt.run(...params);const changes=/^CREATE\s/i.test(sql)?0:Number(x.changes);m.writes+=changes;return {meta:{changes}};}
   };
  },
  async batch(items){
   m.roundtrips++;db.exec('BEGIN');batching=true;
   try{const out=[];for(const x of items)out.push(x.read?await x.all():await x.run());db.exec('COMMIT');return out;}
   catch(e){db.exec('ROLLBACK');throw e;}finally{batching=false;}
  }
 };
 const env={DB,RADIO_EXACT_COUNT_SCHEMA_READY:'true',RADIO_EXPIRY_SCAN_GUARD_READY:'false',RADIO_SKIP_SCHEMA_READY:'true',RADIO_PAIRING_SCHEMA_READY:'false',RADIO_PLUGIN_STATUS_ATOMIC_READY:'false',RADIO_SKIP_STATUS_EXACT_READY:'false'};
 function enabled(on){for(const k of ['RADIO_PAIRING_SCHEMA_READY','RADIO_PLUGIN_STATUS_ATOMIC_READY','RADIO_SKIP_STATUS_EXACT_READY'])env[k]=String(on);}
 async function call(path,body,expected=200){
  m.http++;const url=new URL('https://example.test/api/radio/plugin/'+path);
  const request=new Request(url,{method:'POST',body:JSON.stringify(body)});
  const res=path==='status'?await handleRadioPairing(request,env,url):await handleRadioSkip(request,env,url,()=>{});
  assert.equal(res.status,expected);assert.equal(res.headers.get('Cache-Control'),'no-store');return res.json();
 }
 return {db,env,enabled,call,m};
}
const diff=(a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,b[k]-a[k]]));
test('A4 candidate changes only three opt-in flags; root remains A3b',()=>{
 const root=read('wrangler.jsonc'),next=read('wrangler.realtime-a4.candidate.jsonc');
 const expected=structuredClone(root);
 for(const k of ['RADIO_PAIRING_SCHEMA_READY','RADIO_PLUGIN_STATUS_ATOMIC_READY','RADIO_SKIP_STATUS_EXACT_READY']){
  assert.notEqual(root.vars[k],'true');expected.vars[k]='true';
 }
 assert.deepEqual(next,expected);
});
test('five sizes: paired status with/without nick, private SKIP parity, SQL, round trips and rollback',async()=>{
 for(const size of [1,10,25,50,100]){
  const f=await fixture(size);
  const run=async(path,includeNick)=>{const a={...f.m},data=[];for(let i=0;i<size;i++)data.push(await f.call(path,path==='status'?{token:token(i),...(includeNick?{nick:nick(i)}:{})}:{token:token(i),...track}));return {data,metrics:diff(a,f.m)};};
  try{
   const before=[await run('status',true),await run('status',false),await run('skip-status')];
   f.enabled(true);
   const after=[await run('status',true),await run('status',false),await run('skip-status')];
   f.enabled(false);
   const rollback=[await run('status',true),await run('status',false),await run('skip-status')];
   for(let i=0;i<3;i++){assert.deepEqual(after[i].data,before[i].data);assert.deepEqual(rollback[i],before[i]);}
   for(let i=0;i<size;i++){
    assert.deepEqual(after[0].data[i],{paired:true,active:true,videoId:track.videoId,startedAt:track.startedAt});
    assert.deepEqual(after[2].data[i],{active:true,votes:Math.ceil(size/2),listeners:size,voted:i%2===0});
   }
   for(let i=0;i<3;i++){
    assert.deepEqual(before[i].metrics,{sql:[9,5,5][i]*size,writes:0,roundtrips:[9,5,5][i]*size,http:size});
    assert.deepEqual(after[i].metrics,{sql:[4,3,3][i]*size,writes:0,roundtrips:[3,2,2][i]*size,http:size});
   }
   console.log('A4_PLUGIN_STATUS_AUDIT '+JSON.stringify({size,before:before.map(r=>r.metrics),after:after.map(r=>r.metrics),rollback:rollback.map(r=>r.metrics)}));
  }finally{f.db.close();}
 }
});
test('expired and boundary listeners, absent track, invalid/unknown/revoked pairs, nickname changes and rollback',async()=>{
 const realNow=Date.now;Date.now=()=>200000;
 const f=await fixture(3);
 try{
  f.enabled(true);
  assert.deepEqual(await f.call('status',{token:'bad'},400),{paired:false,active:false});
  assert.deepEqual(await f.call('status',{token:token(99),nick:'Intruder'}),{paired:false,active:false});
  f.db.prepare('UPDATE radio_listeners SET last_seen=? WHERE client_id=?').run(Date.now()-45000,id(0));
  f.db.prepare('UPDATE radio_listeners SET last_seen=? WHERE client_id=?').run(Date.now()-45001,id(1));
  assert.equal((await f.call('status',{token:token(0)})).active,true);
  assert.equal((await f.call('status',{token:token(1)})).active,false);
  assert.equal((await f.call('skip-status',{token:token(0),...track})).listeners,2);
  assert.deepEqual(await f.call('skip-status',{token:token(0),videoId:'lmnopqrstuv',startedAt:456}),{active:true,votes:0,listeners:0,voted:false,trackChanged:true});
  assert.deepEqual(await f.call('skip-status',{token:token(1),...track}),{active:false,votes:0,listeners:0,voted:false});
  const hash=await sha256(token(0)),m={...f.m};
  await f.call('status',{token:token(0),nick:'New Nick'});
  assert.equal(diff(m,f.m).writes,1);
  assert.equal(f.db.prepare('SELECT nick FROM radio_plugin_nicks WHERE token_hash=?').get(hash).nick,'New Nick');
  const same={...f.m};await f.call('status',{token:token(0),nick:'New Nick'});assert.equal(diff(same,f.m).writes,0);
  await f.call('status',{token:token(0),nick:'bad<script>'});assert.equal(f.db.prepare('SELECT nick FROM radio_plugin_nicks WHERE token_hash=?').get(hash).nick,'New Nick');
  // Simulate revocation completed by the existing revoke route, not a cached decision.
  f.db.prepare('INSERT INTO radio_plugin_revocations VALUES(?,?)').run(hash,Date.now());
  f.db.prepare('DELETE FROM radio_plugin_pairings WHERE token_hash=?').run(hash);
  f.db.prepare('DELETE FROM radio_plugin_nicks WHERE token_hash=?').run(hash);
  assert.deepEqual(await f.call('status',{token:token(0),nick:'Resurrect'}),{paired:false,active:false});
  assert.equal(f.db.prepare('SELECT nick FROM radio_plugin_nicks WHERE token_hash=?').get(hash),undefined);
  f.db.exec('DELETE FROM radio_state');
  const absent=await f.call('status',{token:token(2)});
  assert.deepEqual(absent,{paired:true,active:true,videoId:null,startedAt:null});
  f.enabled(false);assert.deepEqual(await f.call('status',{token:token(2)}),absent);
 }finally{f.db.close();Date.now=realNow;}
});
