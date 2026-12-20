import test from 'node:test';
import assert from 'node:assert/strict';
import {handleWom} from '../src/routes/wom.mjs';
test('WOM proxy preserves response limit and cache contract',async()=>{
 for(const route of ['activity','name-changes']){
 const url=new URL('https://example.test/api/wom/'+route);
 const response=await handleWom(new Request(url),url,async upstream=>{
 assert.equal(upstream,'https://api.wiseoldman.net/v2/groups/14406/'+route+'?limit=5');
 return Response.json([1,2,3,4,5,6]);
 });
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'public, max-age=60, s-maxage=60');
 assert.deepEqual(await response.json(),[1,2,3,4,5]);
 }
});
test('WOM proxy preserves failures and unmatched routing',async()=>{
 const url=new URL('https://example.test/api/wom/activity');
 const r=await handleWom(new Request(url),url,async()=>new Response('',{status:503}));
 assert.equal(r.status,502);
 assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal(await handleWom(new Request(url,{method:'POST'}),url),null);
});
