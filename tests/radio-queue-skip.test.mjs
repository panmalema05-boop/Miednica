import test from 'node:test';
import assert from 'node:assert/strict';
import {handleQueueSkip} from '../src/routes/radio-queue-skip.mjs';
const url=new URL('https://example.test/api/radio/queue-skip');
const req=body=>new Request(url,{method:'POST',body:JSON.stringify(body)});
test('queue skip validates input and active listener',async()=>{
 assert.equal((await handleQueueSkip(req({}),{},url)).status,400);
 const env={DB:{prepare:()=>({bind(){return this},run:async()=>{},first:async()=>null})}};
 assert.equal((await handleQueueSkip(req({clientId:'a'.repeat(12),queueId:1}),env,url)).status,403);
});
test('queue removal requires unanimity and does not change current track',async()=>{
 for(const votes of [1,2]){
 const sql=[];
 const env={DB:{prepare(q){sql.push(q);return {bind(){return this},run:async()=>({meta:{changes:1}}),first:async()=>q.includes('AS listeners')?{listeners:2,votes}:{id:1,client_id:'a'.repeat(12)}}}}};
 const r=await handleQueueSkip(req({clientId:'a'.repeat(12),queueId:1}),env,url);
 assert.deepEqual(await r.json(),{success:true,votes,listeners:2,removed:votes===2});
 assert.equal(sql.some(q=>q.startsWith('DELETE FROM radio_queue WHERE')),votes===2);
 assert.ok(!sql.some(q=>q.includes('radio_state')));
 }
});
