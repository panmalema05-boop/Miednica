import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {exactListenerCountSchema} from '../scripts/radio-exact-count-schema.mjs';
import {expiryGuardSchema} from '../scripts/radio-expiry-guard-schema.mjs';
import {listenerCleanupStatements} from '../src/storage/radio-listener-expiry.mjs';
test('conservative expiry guard may refresh its own singleton once while no active listener data changes',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER NOT NULL); INSERT INTO radio_listeners VALUES (\'a\',1000),(\'b\',1001)');
  for(const sql of [...exactListenerCountSchema,...expiryGuardSchema])db.exec(sql);
  db.exec('UPDATE radio_listeners SET last_seen=60000');
  const readRows=()=>db.prepare('SELECT * FROM radio_listeners ORDER BY client_id').all();
  const original=readRows();
  const env={RADIO_EXACT_COUNT_SCHEMA_READY:'true',RADIO_EXPIRY_SCAN_GUARD_READY:'true',DB:{prepare(sql){return {bind(...args){return {sql,args};}};}}};
  const cleanup=cutoff=>listenerCleanupStatements(env,cutoff).map(({sql,args})=>Number(db.prepare(sql).run(...args).changes));
  assert.deepEqual(cleanup(15000),[0,1]);
  assert.deepEqual(readRows(),original);
  assert.equal(db.prepare('SELECT count FROM radio_listener_exact_count WHERE id=1').get().count,2);
  assert.equal(db.prepare('SELECT lower_bound FROM radio_listener_expiry_guard WHERE id=1').get().lower_bound,60000);
  assert.deepEqual(cleanup(15001),[0,0]);
  assert.deepEqual(cleanup(60001),[2,1]);
  assert.equal(db.prepare('SELECT count FROM radio_listener_exact_count WHERE id=1').get().count,0);
 }finally{db.close();}
});
