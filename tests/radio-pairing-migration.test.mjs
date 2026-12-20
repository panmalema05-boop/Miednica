import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {pairedNick,storePairedNick} from '../src/storage/radio-paired-nick.mjs';

test('pairing migration preserves identity and revocations with one read regardless of readiness',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const migration=readFileSync(new URL('../migrations/0004_radio_pairing_schema.sql',import.meta.url),'utf8');
  db.exec(migration);
  db.exec("INSERT INTO radio_plugin_pairings VALUES ('hash-a','client-test-123',100); INSERT INTO radio_plugin_nicks VALUES ('hash-a','Player One'); INSERT INTO radio_plugin_revocations VALUES ('hash-b',200)");
  db.exec(migration);
  let statements=0;
  const DB={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){statements++;return db.prepare(sql).get(...args);},async run(){statements++;return {meta:db.prepare(sql).run(...args)};}};}};
  const request=new Request('https://example.test/api/radio',{headers:{Cookie:'__Host-mennica_radio_client=client-test-123'}});
  const legacy=await pairedNick({DB},request,'different-client');
  const before=statements;
  statements=0;
  const migrated=await pairedNick({DB,RADIO_PAIRING_SCHEMA_READY:'true'},request,'different-client');
  const after=statements;
  assert.deepEqual(legacy,{id:'client-test-123',nick:'Player One'});
  assert.deepEqual(migrated,legacy);
  assert.equal(before,1);assert.equal(after,1);
  await storePairedNick({DB},'hash-b','Revoked');
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM radio_plugin_nicks WHERE token_hash='hash-b'").get().count,0);
  assert.equal(db.prepare("SELECT revoked_at FROM radio_plugin_revocations WHERE token_hash='hash-b'").get().revoked_at,200);
  console.log('PAIRING_SQL_AUDIT',JSON.stringify({legacy:before,migrated:after}));
 }finally{db.close();}
});
