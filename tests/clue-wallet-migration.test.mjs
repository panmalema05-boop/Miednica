import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleClueWallet} from '../src/routes/clue-wallet.mjs';
import {sha256} from '../src/auth.mjs';
const migration=readFileSync(new URL('../migrations/0005_clue_wallet_schema.sql',import.meta.url),'utf8');
test('legacy wallet upgrade preserves existing balance',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("CREATE TABLE clue_skip_balances(token_hash TEXT PRIMARY KEY,balance INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL); INSERT INTO clue_skip_balances VALUES ('old',3,100)");
  db.exec(migration);
  if(!db.prepare('PRAGMA table_info(clue_skip_balances)').all().some(c=>c.name==='hard_balance'))db.exec('ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0');
  db.exec(migration);
  assert.deepEqual({...db.prepare("SELECT * FROM clue_skip_balances WHERE token_hash='old'").get()},{token_hash:'old',balance:3,updated_at:100,hard_balance:0});
 }finally{db.close();}
});
test('wallet balance response stays identical with one read regardless of readiness',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const token='a'.repeat(64), hash=await sha256(token);
  db.exec(migration);
  db.prepare('INSERT INTO clue_skip_balances(token_hash,balance,updated_at,hard_balance) VALUES (?,?,?,?)').run(hash,3,100,1);
  db.exec(migration);
  let statements=0;
  const DB={prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){statements++;return db.prepare(sql).get(...args);},async run(){statements++;return {meta:db.prepare(sql).run(...args)};}};}};
  const url=new URL('https://example.test/api/clue/balance');
  async function scenario(ready){
   statements=0;
   const response=await handleClueWallet(new Request(url,{headers:{Cookie:'__Host-clue_wallet='+token}}),{DB,CLUE_WALLET_SCHEMA_READY:ready},url,async()=>{});
   assert.equal(response.status,200);
   return {body:await response.json(),cache:response.headers.get('Cache-Control'),cookie:response.headers.get('Set-Cookie'),statements};
  }
  const legacy=await scenario('false'), migrated=await scenario('true');
  assert.deepEqual(legacy.body,{balance:3,hardBalance:1});
  assert.deepEqual(migrated,{...legacy,statements:1});
  assert.equal(legacy.statements,1);
  assert.equal(db.prepare('SELECT updated_at FROM clue_skip_balances WHERE token_hash=?').get(hash).updated_at,100);
  console.log('CLUE_WALLET_SQL_AUDIT',JSON.stringify({legacy:legacy.statements,migrated:migrated.statements}));
 }finally{db.close();}
});
