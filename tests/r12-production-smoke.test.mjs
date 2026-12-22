import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyPartyPeek} from '../scripts/r12-production-smoke.mjs';

const legacy={status:400,body:{error:'Unknown action'}};
const good={status:200,body:{parties:[]}};
function fixture(sequence){
 let calls=0;const delays=[];
 const request=async(url,init)=>{
  assert.equal(new URL(url).pathname,'/api/party-finder');
  assert.equal(init.method,'POST');
  assert.deepEqual(JSON.parse(init.body),{token:'A'.repeat(43),action:'peek'});
  assert.ok(calls<sequence.length,'Unexpected extra request');
  const next=sequence[calls++];
  return Response.json(next.body,{status:next.status});
 };
 return {options:{request,sleep:async n=>delays.push(n),token:'A'.repeat(43)},calls:()=>calls,delays};
}

test('exact legacy R7 response can converge to R12 without weakening required 200',async()=>{
 const f=fixture([legacy,legacy,good]);
 await verifyPartyPeek(f.options);
 assert.equal(f.calls(),3);
 assert.deepEqual(f.delays,[8000,8000]);
});
test('persistent legacy response fails after bounded retry',async()=>{
 const f=fixture([legacy,legacy,legacy,legacy]);
 await assert.rejects(verifyPartyPeek(f.options),/HTTP 400 legacyAction=true attempt=4/);
 assert.equal(f.calls(),4);
 assert.equal(f.delays.length,3);
});
for(const issue of [{status:400,body:{error:'Invalid action'}},{status:500,body:{error:'Unavailable'}},{status:401,body:{error:'Unauthorized'}}]){
 test('non-legacy HTTP '+issue.status+' fails immediately',async()=>{
  const f=fixture([issue]);
  await assert.rejects(verifyPartyPeek(f.options),new RegExp('HTTP '+issue.status));
  assert.equal(f.calls(),1);assert.deepEqual(f.delays,[]);
 });
}
test('malformed success response fails instead of masking incompatible API',async()=>{
 const f=fixture([{status:200,body:{}}]);
 await assert.rejects(verifyPartyPeek(f.options),/party response contract/);
 assert.equal(f.calls(),1);
});
