import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAdminTrees} from '../src/routes/admin-trees.mjs';
test('anonymous users cannot manage contest trees',async()=>{
 const url=new URL('https://example.test/api/admin/trees');
 for(const method of ['GET','POST','DELETE']){
 const r=await handleAdminTrees(new Request(url,{method}),{},url);
 assert.equal(r.status,401);
 }
});
test('public contest routes remain independent',async()=>{
 const url=new URL('https://example.test/api/trees');
 assert.equal(await handleAdminTrees(new Request(url),{},url),null);
});
