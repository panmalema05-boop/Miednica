import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
const request=(path,options)=>new Request('https://example.test'+path,options);
test('worker routes anonymous requests without database access',async()=>{
 const env={};
 for(const [path,method,status] of [
 ['/api/admin/status','GET',200],
 ['/api/admin/news','GET',401],
 ['/api/admin/trees','GET',401],
 ['/api/radio/bans','GET',401],
 ['/api/admin/login','POST',400]
 ]){
 const r=await worker.fetch(request(path,method==='POST'?{method,body:'{}'}:{method}),env);
 assert.equal(r.status,status,path);
 }
 const r=await worker.fetch(request('/radio-banned.html'),env);
 assert.equal(r.status,302);
 assert.equal(r.headers.get('location'),'https://example.test/');
});
test('worker preserves static asset fallback and removed legacy admin routes',async()=>{
 const env={ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)}};
 assert.equal(await (await worker.fetch(request('/'),env)).text(),'/');
 for(const path of ['/admin','/admin.html']){
  const response=await worker.fetch(request(path),env);
  assert.equal(response.status,404,path);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
 }
});
test('worker dispatches public contest and news to their own queries',async()=>{
 const env={DB:{prepare(q){return {all:async()=>({results:[{source:q.includes('FROM trees')?'trees':q.includes('FROM news_posts')?'news':'unexpected'}]})}}}};
 for(const source of ['trees','news']){
 const r=await worker.fetch(request('/api/'+source),env);
 assert.deepEqual(await r.json(),[{source}]);
 }
});
