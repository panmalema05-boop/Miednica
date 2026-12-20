import test from 'node:test';
import assert from 'node:assert/strict';
import {handleChat} from '../src/routes/chat.mjs';
const url=new URL('https://example.test/api/chat');
test('chat history preserves chronological order and cache policy',async()=>{
 const env={DB:{prepare(sql){assert.match(sql,/ORDER BY id DESC LIMIT 40/);return {all:async()=>({results:[{id:2},{id:1}]})}}}};
 const r=await handleChat(new Request(url),env,url);
 assert.deepEqual(await r.json(),[{id:1},{id:2}]);
 assert.equal(r.headers.get('cache-control'),'no-store');
});
test('chat rejects unauthorized writes before touching database',async()=>{
 for(const method of ['POST','DELETE']){
 const r=await handleChat(new Request(url,{method}),{},url);
 assert.equal(r.status,401);
 }
 assert.equal((await handleChat(new Request(url,{method:'PUT'}),{},url)).status,405);
 const other=new URL('https://example.test/other');
 assert.equal(await handleChat(new Request(other),{},other),null);
});
