import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleRadioSkip} from '../src/routes/radio-skip.mjs';
import {sha256} from '../src/auth.mjs';

test('RuneLite skip status migration reduces SQL while preserving response',async()=>{
 const token='a'.repeat(48), videoId='abcdefghijk', startedAt=123;
 async function scenario(ready){
  const db=new DatabaseSync(':memory:');
  try{
   db.exec(readFileSync(new URL('../migrations/0003_radio_skip_schema.sql',import.meta.url),'utf8'));
   db.exec('CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT); CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER); CREATE TABLE radio_state(id INTEGER PRIMARY KEY,video_id TEXT,started_at INTEGER)');
   db.prepare('INSERT INTO radio_plugin_pairings VALUES (?,?)').run(await sha256(token),'client-a');
   db.prepare('INSERT INTO radio_listeners VALUES (?,?)').run('client-a',Date.now());
   db.prepare('INSERT INTO radio_state VALUES (1,?,?)').run(videoId,startedAt);
   db.prepare('INSERT INTO radio_skip_votes VALUES (?,?,?,?)').run('client-a',videoId,startedAt,124);
   let statements=0;
   const DB={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){statements++;return db.prepare(sql).get(...args);},async run(){statements++;return {meta:db.prepare(sql).run(...args)};}};}};
   const url=new URL('https://example.test/api/radio/plugin/skip-status');
   const response=await handleRadioSkip(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,videoId,startedAt})}),{DB,RADIO_SKIP_SCHEMA_READY:ready},url,async()=>{});
   assert.equal(response.status,200);
   return {body:await response.json(),cache:response.headers.get('Cache-Control'),statements};
  }finally{db.close();}
 }
 const legacy=await scenario('false'), migrated=await scenario('true');
 assert.deepEqual(legacy.body,{active:true,votes:1,listeners:1,voted:true});
 assert.deepEqual(migrated.body,legacy.body);
 assert.equal(migrated.cache,legacy.cache);
 assert.equal(legacy.statements,7);
 assert.equal(migrated.statements,5);
 console.log('SKIP_STATUS_SQL_AUDIT',JSON.stringify({legacy:legacy.statements,migrated:migrated.statements}));
});
