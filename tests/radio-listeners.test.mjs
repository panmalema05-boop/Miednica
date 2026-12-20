import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioListeners} from '../src/routes/radio-listeners.mjs';
const url=new URL('https://example.test/api/radio/listeners');
const req=body=>new Request(url,{method:'POST',body:JSON.stringify(body)});
test('listener validation',async()=>{
 assert.equal((await handleRadioListeners(req({}),{},url)).status,400);
});
test('last listener transition preserves queue cleanup',async()=>{
 for(const count of [0,1]){
 const batches=[];
 const env={DB:{prepare(q){return {q,bind(){return this},run:async()=>({meta:{changes:1}}),first:async()=>q.includes('AS count')?{count}:q.includes('SELECT listener_count')?{listener_count:1}:{has_listeners:1}}},batch:async statements=>batches.push(statements.map(s=>s.q))}};
 const r=await handleRadioListeners(req({clientId:'a'.repeat(12),enabled:count>0}),env,url);
 assert.deepEqual(await r.json(),{success:true,count});
 assert.equal(batches.length,count===0?1:0);
 if(count===0) assert.ok(batches[0].includes('DELETE FROM radio_queue'));
 }
});
