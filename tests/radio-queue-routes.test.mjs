import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioQueue} from '../src/routes/radio-queue.mjs';
test('queue rejects invalid nickname and URL',async()=>{
 const url=new URL('https://example.test/api/radio');
 for(const body of [{},{requestedBy:'Player',url:'https://example.test'}]){
 const r=await handleRadioQueue(new Request(url,{method:'POST',body:JSON.stringify(body)}),{},url,async()=>{});
 assert.equal(r.status,400);
 }
});
test('advance rejects stale track',async()=>{
 const url=new URL('https://example.test/api/radio/advance');
 const env={DB:{prepare:()=>({first:async()=>null})}};
 const r=await handleRadioQueue(new Request(url,{method:'POST',body:'{}'}),env,url,async()=>{});
 assert.equal(r.status,409);
 assert.deepEqual(await r.json(),{success:false,stale:true});
});
test('empty queue response retains wallet and vote fields',async()=>{
 const url=new URL('https://example.test/api/radio');
 const env={DB:{prepare(q){return {bind(){return this},run:async()=>{},all:async()=>({results:[]}),first:async()=>q.includes('has_listeners')?{has_listeners:0}:null}}}};
 const r=await handleRadioQueue(new Request(url),env,url,async()=>{});
 const {serverNow,...body}=await r.json();
 assert.equal(typeof serverNow,'number');
 assert.deepEqual(body,{state:null,queue:[],listenerCount:0,skipVoteCount:0,skipVotedByMe:false,clueSkipBalance:0,clueStandardSkipBalance:0,clueHardSkipBalance:0});
});

test('advance accepts short completed tracks without a 20 second minimum',async()=>{
 const url=new URL('https://example.test/api/radio/advance');
 const startedAt=Date.now()-1000;
 const env={DB:{prepare(q){return {bind(){return this},first:async()=>q.includes('radio_state')?{current_queue_id:1,video_id:'abcdefghijk',started_at:startedAt}:{id:2,video_id:'lmnopqrstuv'},run:async()=>({meta:{changes:1}})}},batch:async()=>[]}};
 const r=await handleRadioQueue(new Request(url,{method:'POST',body:JSON.stringify({videoId:'abcdefghijk',startedAt})}),env,url,async()=>{});
 assert.equal(r.status,200);
 assert.equal((await r.json()).success,true);
});
