import test from 'node:test';
import assert from 'node:assert/strict';
import {handleContest} from '../src/routes/contest.mjs';
test('public trees preserve ordering',async()=>{
 const url=new URL('https://example.test/api/trees');
 const env={DB:{prepare(q){assert.match(q,/ORDER BY id ASC/);return {all:async()=>({results:[{id:1}]})}}}};
 assert.deepEqual(await (await handleContest(new Request(url),env,url)).json(),[{id:1}]);
});
test('vote rejects missing token and duplicate vote',async()=>{
 const url=new URL('https://example.test/api/vote');
 const req=body=>new Request(url,{method:'POST',body:JSON.stringify(body)});
 assert.equal((await handleContest(req({}),{},url)).status,400);
 const env={DB:{prepare:()=>({bind(){return this},first:async()=>({tree_id:7})})}};
 const r=await handleContest(req({treeId:8,accessToken:'fixture'}),env,url,async()=>Response.json({id:'fixture'}));
 assert.equal(r.status,403);
 assert.equal((await r.json()).votedTreeId,7);
});
