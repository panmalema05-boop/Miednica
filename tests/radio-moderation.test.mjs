import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioModeration} from '../src/routes/radio-moderation.mjs';
test('anonymous users cannot access moderation',async()=>{
 for(const [path,method] of [['bans','GET'],['admin','POST'],['admin','DELETE']]){
 const url=new URL('https://example.test/api/radio/'+path);
 let schemaCalls=0;
 const r=await handleRadioModeration(new Request(url,{method}),{},url,async()=>{schemaCalls++;});
 assert.equal(schemaCalls,0,'unauthorized moderation must not initialize D1 schema');
 assert.equal(r.status,401);
 assert.equal(r.headers.get('cache-control'),'no-store');
 }
});
test('unrelated route is not handled',async()=>{
 const url=new URL('https://example.test/api/radio');
 assert.equal(await handleRadioModeration(new Request(url),{},url),null);
});
