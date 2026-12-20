import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {ensureRadioBanTables} from '../src/storage/radio-moderation.mjs';

const names=['0001_radio_heartbeat_schema','0002_radio_moderation_schema','0003_radio_skip_schema','0004_radio_pairing_schema','0005_clue_wallet_schema'];
test('combined migrations preserve populated legacy data and are repeatable',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE radio_queue(id INTEGER PRIMARY KEY); CREATE TABLE clue_skip_balances(token_hash TEXT PRIMARY KEY,balance INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL); INSERT INTO radio_queue VALUES(1); INSERT INTO clue_skip_balances VALUES(\'wallet\',3,100)');
  const apply=()=>{for(const name of names)db.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));};
  apply();
  const DB={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async all(){return {results:db.prepare(sql).all(...args)};},async run(){return {meta:db.prepare(sql).run(...args)};}};}};
  await ensureRadioBanTables({DB});
  if(!db.prepare('PRAGMA table_info(clue_skip_balances)').all().some(c=>c.name==='hard_balance'))db.exec('ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0');
  db.exec("UPDATE radio_queue SET queue_position=42; UPDATE clue_skip_balances SET hard_balance=1; UPDATE radio_plugin_status SET listener_count=5; UPDATE radio_listener_status SET has_listeners=0; INSERT INTO radio_plugin_events(message,created_at) VALUES ('event',100); INSERT INTO radio_plugin_listener_events(message,created_at) VALUES ('listener',100); INSERT INTO radio_plugin_pairings VALUES ('hash','client-test-123',100); INSERT INTO radio_plugin_nicks VALUES ('hash','Player One'); INSERT INTO radio_plugin_revocations VALUES ('revoked',100); INSERT INTO radio_skip_votes VALUES ('client-test-123','abcdefghijk',100,101); INSERT INTO radio_banned_tracks VALUES ('abcdefghijk','Track',NULL,'admin',100); INSERT INTO radio_ban_history(video_id,title,action,actor_role,created_at) VALUES ('abcdefghijk','Track','ban','admin',100)");
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
  const snapshot=()=>tables.map(name=>[name,db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all()]);
  const before=snapshot();
  apply();
  assert.deepEqual(snapshot(),before);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(db.prepare('SELECT queue_position FROM radio_queue').get().queue_position,42);
  assert.equal(db.prepare('SELECT balance FROM clue_skip_balances').get().balance,3);
  assert.equal(db.prepare('SELECT hard_balance FROM clue_skip_balances').get().hard_balance,1);
  for(const name of ['idx_radio_ban_history_created','idx_radio_skip_votes_track'])assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name=?").get(name));
  console.log('COMBINED_D1_MIGRATION_AUDIT',JSON.stringify({migrations:names.length,tables:tables.length,integrity:'ok',dataPreserved:true}));
 }finally{db.close();}
});

import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';
import {handleRadioSkip} from '../src/routes/radio-skip.mjs';
import {handleClueWallet} from '../src/routes/clue-wallet.mjs';
import {pairedNick} from '../src/storage/radio-paired-nick.mjs';
import {sha256} from '../src/auth.mjs';

test('all readiness flags enabled together and disabled again preserve API responses',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  for(const name of names)db.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
  db.exec('CREATE TABLE radio_queue(id INTEGER PRIMARY KEY,queue_position INTEGER); CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL); CREATE TABLE radio_state(id INTEGER PRIMARY KEY,video_id TEXT,started_at INTEGER); INSERT INTO radio_state VALUES(1,\'abcdefghijk\',123); UPDATE radio_plugin_status SET listener_count=1');
  const token='a'.repeat(48),wallet='b'.repeat(64),clientId='client-test-123';
  const hash=await sha256(token);
  db.prepare('INSERT INTO radio_plugin_pairings VALUES (?,?,?)').run(hash,clientId,100);
  db.prepare('INSERT INTO radio_plugin_nicks VALUES (?,?)').run(hash,'Player One');
  db.prepare('INSERT INTO radio_skip_votes VALUES (?,?,?,?)').run(clientId,'abcdefghijk',123,124);
  db.prepare('INSERT INTO clue_skip_balances(token_hash,balance,updated_at,hard_balance) VALUES (?,?,?,?)').run(await sha256(wallet),3,100,1);
  let statements=0;
  const DB={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async all(){statements++;return {results:db.prepare(sql).all(...args)};},async first(){statements++;return db.prepare(sql).get(...args);},async run(){statements++;return {meta:db.prepare(sql).run(...args)};}};}};
  async function scenario(ready){
   const env={DB,RADIO_HEARTBEAT_SCHEMA_READY:ready,RADIO_MODERATION_SCHEMA_READY:ready,RADIO_SKIP_SCHEMA_READY:ready,RADIO_PAIRING_SCHEMA_READY:ready,CLUE_WALLET_SCHEMA_READY:ready};
   statements=0;
   const ensure=()=>ensureRadioBanTables(env);
   const request=(path,body,cookie)=>new Request('https://example.test'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
   const heartbeat=request('/api/radio/listeners',{clientId,enabled:true});
   const skip=request('/api/radio/plugin/skip-status',{token,videoId:'abcdefghijk',startedAt:123});
   const balance=request('/api/clue/balance',null,'__Host-clue_wallet='+wallet);
   const responses=[await handleRadioListeners(heartbeat,env,new URL(heartbeat.url)),await handleRadioSkip(skip,env,new URL(skip.url),ensure),await handleClueWallet(balance,env,new URL(balance.url),ensure)];
   const identity=await pairedNick(env,request('/api/radio',null,'__Host-mennica_radio_client='+clientId),clientId);
   await ensure();
   const payloads=await Promise.all(responses.map(async r=>{assert.equal(r.status,200);return {body:await r.json(),cache:r.headers.get('Cache-Control')};}));
   return {payloads,identity,statements};
  }
  const legacy=await scenario('false'), optimized=await scenario('true'), rollback=await scenario('false');
  assert.deepEqual(legacy.payloads.map(r=>r.body),[{success:true,count:1},{active:true,votes:1,listeners:1,voted:true},{balance:3,hardBalance:1}]);
  assert.deepEqual(legacy.identity,{id:clientId,nick:'Player One'});
  assert.deepEqual(optimized,{...legacy,statements:14});
  assert.equal(legacy.statements,31);
  assert.deepEqual(rollback,legacy);
  console.log('COMBINED_FLAGS_SQL_AUDIT',JSON.stringify({legacy:legacy.statements,optimized:optimized.statements,rollback:rollback.statements}));
 }finally{db.close();}
});
