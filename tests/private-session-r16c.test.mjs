import test from "node:test";
import assert from "node:assert/strict";
import {parsePrivateSessionMessage,readPrivateSessionHash} from "../src/realtime/private-session.mjs";
const token="a".repeat(48),hash="b".repeat(64);
test("private session requires explicit version and valid token",()=>{
  assert.deepEqual(parsePrivateSessionMessage(JSON.stringify({version:1,type:"private-session-auth",token})),{token});
  for(const raw of ["null","{}",JSON.stringify({version:2,type:"private-session-auth",token}),JSON.stringify({version:1,type:"private-session-auth",token:"bad"}),"x".repeat(257)])assert.equal(parsePrivateSessionMessage(raw),null);
});
test("lookup is digest scoped and expires at listener cutoff",async()=>{
  let calls=0;
  const db={prepare(sql){calls++;assert.match(sql,/p.token_hash=\?/);assert.match(sql,/radio_plugin_revocations/);return {bind(...args){assert.deepEqual(args,[55000,hash]);return {first:async()=>({clientId:"browser123456",active:1,lastSeen:90000,videoId:"abcdefghijk",startedAt:80000})}}}}};
  assert.deepEqual(await readPrivateSessionHash(db,hash,100000),{clientId:"browser123456",paired:true,active:true,activeUntil:135000,videoId:"abcdefghijk",startedAt:80000});
  assert.equal(calls,1);
});
test("missing or revoked pairing fails closed",async()=>{
  const db={prepare(){return {bind(){return {first:async()=>null}}}}};
  assert.deepEqual(await readPrivateSessionHash(db,hash),{paired:false,active:false});
  await assert.rejects(readPrivateSessionHash(db,"bad"));
});

test("real SQLite isolates tokens, revocation and listener expiry",async()=>{
  const {DatabaseSync}=await import("node:sqlite");
  const sqlite=new DatabaseSync(":memory:");
  try{
    sqlite.exec("CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT); CREATE TABLE radio_plugin_revocations(token_hash TEXT PRIMARY KEY); CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER); CREATE TABLE radio_state(id INTEGER PRIMARY KEY,video_id TEXT,started_at INTEGER)");
    const other="c".repeat(64);
    sqlite.prepare("INSERT INTO radio_plugin_pairings VALUES (?,?)").run(hash,"a");
    sqlite.prepare("INSERT INTO radio_plugin_pairings VALUES (?,?)").run(other,"b");
    sqlite.exec("INSERT INTO radio_listeners VALUES ('a',55000),('b',54999); INSERT INTO radio_state VALUES (1,'video',80000)");
    const db={prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args)}}}}};
    assert.equal((await readPrivateSessionHash(db,hash,100000)).active,true);
    assert.equal((await readPrivateSessionHash(db,other,100000)).active,false);
    assert.equal((await readPrivateSessionHash(db,hash,100001)).active,false);
    sqlite.prepare("INSERT INTO radio_plugin_revocations VALUES (?)").run(hash);
    assert.deepEqual(await readPrivateSessionHash(db,hash,100000),{paired:false,active:false});
    assert.equal((await readPrivateSessionHash(db,other,100000)).clientId,"b");
  }finally{sqlite.close();}
});

test("expiry cleanup returns only expired identities without a separate SELECT",async()=>{
 const {DatabaseSync}=await import("node:sqlite");
 const {listenerCleanupStatements}=await import("../src/storage/radio-listener-expiry.mjs");
 const sqlite=new DatabaseSync(":memory:");
 try{
 sqlite.exec("CREATE TABLE radio_listeners(client_id TEXT PRIMARY KEY,last_seen INTEGER); INSERT INTO radio_listeners VALUES ('expired',54999),('boundary',55000),('fresh',90000)");
 const env={DB:{prepare(sql){return {bind(...args){return {sql,args}}}}}};
 const [statement]=listenerCleanupStatements(env,55000,true);
 assert.deepEqual(sqlite.prepare(statement.sql).all(...statement.args).map(x=>x.client_id),["expired"]);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM radio_listeners").get().n,2);
 assert.doesNotMatch(listenerCleanupStatements(env,55000)[0].sql,/RETURNING/);
 }finally{sqlite.close();}
});

test("R16c steady-state status workload model for 1, 5, 10 and 25 clients",async()=>{
 for(const clients of [1,5,10,25]){
  let reads=0;
  const db={prepare(){reads++;return {bind(){return {first:async()=>({clientId:"synthetic",active:1,lastSeen:100000})}}}}};
  for(let tick=0;tick<3600;tick+=46){
   await Promise.all(Array.from({length:clients},()=>readPrivateSessionHash(db,hash,100000+tick*1000)));
  }
  assert.equal(reads,79*clients);
  console.log(JSON.stringify({clients,model:"steady state, 2s scheduler, 45s refresh threshold",legacyActiveStatusReads:720*clients,legacyInactiveStatusReads:240*clients,privateStatusReads:reads,periodicStatusHttp:0,excluded:"initial HTTP, nick updates, invalidations, reconnects, other snapshot fields and presence reads"}));
 }
});
