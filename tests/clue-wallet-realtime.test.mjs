import test from 'node:test';
import assert from 'node:assert/strict';
import {handleClueWallet} from '../src/routes/clue-wallet.mjs';

async function fixture({enabled=true,exists=true,remove=true,spend=true,fail=false,action='remove'}={}){
 const topics=[],jobs=[];
 const env={REALTIME_ENABLED:String(enabled),CLUE_WALLET_SCHEMA_READY:'true',REALTIME_HUB:{idFromName:n=>n,get:()=>({async publish(topic){topics.push(topic);if(fail)throw Error('offline');}})},DB:{
 prepare(sql){return {bind(){return this;},async first(){
  if(sql.includes('SELECT balance'))return {balance:0,hard_balance:0};
  if(sql.includes('FROM radio_state'))return {current_queue_id:1,video_id:'abcdefghijk',started_at:123};
  return exists?{id:2,video_id:'lmnopqrstuv'}:null;
 },async run(){return {meta:{changes:sql.includes(' - 1')?Number(spend):sql.startsWith('DELETE FROM radio_queue WHERE')||sql.startsWith('UPDATE radio_state')?Number(remove):1}};}};},async batch(){} }};
 const url=new URL('https://example.test/api/clue/use');
 const r=await handleClueWallet(new Request(url,{method:'POST',headers:{Cookie:'__Host-clue_wallet='+'a'.repeat(64)},body:JSON.stringify({action,queueId:2})}),env,url,async()=>{}, {waitUntil(p){jobs.push(p);}});
 await Promise.all(jobs);return {status:r.status,body:await r.json(),topics};
}
test('wallet skip and queue removal publish only public radio invalidations',async()=>{
 for(const action of ['remove','skip'])assert.deepEqual(await fixture({action}),{status:200,body:{success:true,balance:0,hardBalance:0},topics:['radio']});
});
test('failed or disabled wallet mutations never publish',async()=>{
 for(const [options,status] of [[{exists:false},409],[{remove:false},409],[{spend:false},403],[{enabled:false},200]]){
  const r=await fixture(options);assert.equal(r.status,status);assert.deepEqual(r.topics,[]);
 }
});
test('wallet publication failure preserves successful response',async()=>{
 assert.deepEqual(await fixture({fail:true}),{status:200,body:{success:true,balance:0,hardBalance:0},topics:['radio']});
});
