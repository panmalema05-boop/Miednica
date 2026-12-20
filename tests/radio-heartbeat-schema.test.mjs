import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

test('heartbeat schema is idempotent and preserves existing plugin events and status',()=>{
 const source=readFileSync(new URL('../src/routes/radio-listeners.mjs',import.meta.url),'utf8');
 const statements=[...source.matchAll(/prepare\("((?:CREATE TABLE IF NOT EXISTS|INSERT OR IGNORE INTO)[^"]+)"\)/g)].map(m=>m[1]);
 assert.equal(statements.length,6);
 const db=new DatabaseSync(':memory:');
 try{
  for(const sql of statements)db.exec(sql);
  db.exec("UPDATE radio_plugin_status SET listener_count=25 WHERE id=1; UPDATE radio_listener_status SET has_listeners=0 WHERE id=1; INSERT INTO radio_plugin_events(message,created_at) VALUES ('existing',123); INSERT INTO radio_plugin_listener_events(message,created_at) VALUES ('listener',456)");
  for(const sql of statements)db.exec(sql);
  assert.equal(db.prepare('SELECT listener_count FROM radio_plugin_status WHERE id=1').get().listener_count,25);
  assert.equal(db.prepare('SELECT has_listeners FROM radio_listener_status WHERE id=1').get().has_listeners,0);
  assert.equal(db.prepare('SELECT message FROM radio_plugin_events').get().message,'existing');
  assert.equal(db.prepare('SELECT message FROM radio_plugin_listener_events').get().message,'listener');
 }finally{db.close();}
});

test('heartbeat migration works on fresh and populated SQLite databases',()=>{
 const migration=readFileSync(new URL('../migrations/0001_radio_heartbeat_schema.sql',import.meta.url),'utf8');
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(migration);
  assert.equal(db.prepare('SELECT listener_count FROM radio_plugin_status WHERE id=1').get().listener_count,0);
  assert.equal(db.prepare('SELECT has_listeners FROM radio_listener_status WHERE id=1').get().has_listeners,1);
  db.exec("UPDATE radio_plugin_status SET listener_count=15 WHERE id=1; UPDATE radio_listener_status SET has_listeners=0 WHERE id=1; INSERT INTO radio_plugin_events(message,created_at) VALUES ('old',123); INSERT INTO radio_plugin_listener_events(message,created_at) VALUES ('old listener',456)");
  db.exec(migration);
  assert.equal(db.prepare('SELECT listener_count FROM radio_plugin_status WHERE id=1').get().listener_count,15);
  assert.equal(db.prepare('SELECT has_listeners FROM radio_listener_status WHERE id=1').get().has_listeners,0);
  assert.equal(db.prepare('SELECT message FROM radio_plugin_events').get().message,'old');
  assert.equal(db.prepare('SELECT message FROM radio_plugin_listener_events').get().message,'old listener');
 }finally{db.close();}
});

import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';
test('migrated heartbeat skips six SQL statements without changing response',async()=>{
 const migration=readFileSync(new URL('../migrations/0001_radio_heartbeat_schema.sql',import.meta.url),'utf8');
 async function scenario(ready){
  const db=new DatabaseSync(':memory:');
  try{
   db.exec(migration);
   db.exec("CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL); UPDATE radio_plugin_status SET listener_count=1 WHERE id=1");
   let statements=0;
   const DB={prepare(sql){
    let args=[];
    return {bind(...values){args=values;return this;},
     async run(){statements++;return {meta:db.prepare(sql).run(...args)};},
     async first(){statements++;return db.prepare(sql).get(...args);}
    };
   }};
   const url=new URL('https://example.test/api/radio/listeners');
   const response=await handleRadioListeners(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:'test-client-123',enabled:true})}),{DB,RADIO_HEARTBEAT_SCHEMA_READY:ready},url);
   assert.equal(response.status,200);
   return {body:await response.json(),statements};
  }finally{db.close();}
 }
 const legacy=await scenario('false'), migrated=await scenario('true');
 assert.deepEqual(legacy.body,{success:true,count:1});
 assert.deepEqual(migrated.body,legacy.body);
 assert.equal(legacy.statements-migrated.statements,6);
 console.log('HEARTBEAT_SQL_AUDIT',JSON.stringify({legacy:legacy.statements,migrated:migrated.statements}));
});
