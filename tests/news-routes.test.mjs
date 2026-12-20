import test from 'node:test';
import assert from 'node:assert/strict';
import {handleNews} from '../src/routes/news.mjs';
test('public news preserves array and descending order',async()=>{
 const url=new URL('https://example.test/api/news');
 const rows=[{id:2,title:'Fixture',caption:'Test'}];
 const env={DB:{prepare(q){assert.match(q,/ORDER BY created_at DESC/);return {all:async()=>({results:rows})}}}};
 const r=await handleNews(new Request(url),env,url);
 assert.deepEqual(await r.json(),rows);
});
test('anonymous admin news requests denied',async()=>{
 const url=new URL('https://example.test/api/admin/news');
 for(const method of ['GET','POST','DELETE']){
 const r=await handleNews(new Request(url,{method}),{},url);
 assert.equal(r.status,401);
 }
});
