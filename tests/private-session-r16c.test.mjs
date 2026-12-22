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
