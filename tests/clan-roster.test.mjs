import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleClanRoster, normalizeRoster, minimumRosterSize } from '../src/routes/clan-roster.mjs';
import { sha256 } from '../src/auth.mjs';

// Real isolated SQLite (D1-compatible statements); no production network or database.
function fixture() {
  const db = new DatabaseSync(':memory:');
  const dbApi = {
    prepare(sql) {
      let args=[];
      return {
        bind(...values){args=values;return this;},
        async first(){return db.prepare(sql).get(...args)??null;},
        async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}
      };
    },
    async batch(statements){const results=[];for(const statement of statements)results.push(await statement.run());return results;}
  };
  db.exec('CREATE TABLE radio_plugin_pairings (token_hash TEXT PRIMARY KEY, client_id TEXT, created_at INTEGER); CREATE TABLE radio_plugin_revocations (token_hash TEXT PRIMARY KEY, revoked_at INTEGER);');
  const original = [{name:'Leader',rank:'Owner'}, ...Array.from({length:9},(_,i)=>({name:'Member '+i,rank:'Captain'}))];
  const env = { DB:dbApi, ASSETS:{fetch:async()=>Response.json(original)} };
  const url = new URL('https://example.test/api/clan/roster');
  const token='x'.repeat(43);
  const post=members=>handleClanRoster(new Request(url,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({members})}),env,url);
  const get=()=>handleClanRoster(new Request(url),env,url);
  return {db,env,original,url,token,post,get};
}
test('complete roster validation, duplicate names, owner, and shrink threshold',()=>{
  assert.equal(normalizeRoster([]),null);
  assert.equal(normalizeRoster([{name:'Leader',rank:'Captain'}]),null);
  assert.equal(normalizeRoster([{name:'Leader',rank:'Owner'},{name:'leader',rank:'Captain'}]),null);
  assert.equal(normalizeRoster([{name:'A_B',rank:'Owner'},{name:'a b',rank:'Captain'}]),null);
  assert.equal(normalizeRoster([{name:'<script>',rank:'Owner'}]),null);
  assert.deepEqual(normalizeRoster([{name:'NewRank',rank:'Future Rank'},{name:'Leader',rank:'Owner'}]),[{name:'Leader',rank:'Owner'},{name:'NewRank',rank:'Future Rank'}]);
  assert.equal(minimumRosterSize(494),396);
});
test('any active pairing can write, unchanged data, partial rejection, rank change, removal and revocation',async()=>{
  const {db,env,original,token,post,get}=fixture();
  const hash=await sha256(token);
  try{
    assert.equal((await post(original)).status,403);
    db.prepare('INSERT INTO radio_plugin_pairings VALUES (?,?,?)').run(hash,'browser',1);
    assert.equal((await get()).status,404);
    assert.equal((await post(original.slice(0,7))).status,409);
    assert.equal((await get()).status,404);
    let response=await post(original);
    assert.equal(response.status,200);assert.equal((await response.json()).changed,true);
    response=await post(original.slice().reverse());
    assert.equal((await response.json()).changed,false);
    response=await post(original.slice(0,4));assert.equal(response.status,409);
    assert.equal((await (await get()).json()).length,10);
    const next=original.slice(0,9).map(x=>x.name==='Member 0'?{...x,rank:'General'}:x);
    response=await post(next);assert.equal(response.status,200);
    const published=await (await get()).json();
    assert.equal(published.length,9);assert.equal(published.find(x=>x.name==='Member 0').rank,'General');
    db.prepare('INSERT INTO radio_plugin_revocations VALUES (?,?)').run(hash,2);
    assert.equal((await post(original)).status,403);
  }finally{db.close();}
});
