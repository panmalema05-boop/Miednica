import test from "node:test";
import assert from "node:assert/strict";
import {handleRadioQueue} from "../src/routes/radio-queue.mjs";
async function advance({stale=false,changes=1,fail=false,enabled=true,batchFail=false}={}){
 const published=[],pending=[];
 const env={REALTIME_ENABLED:String(enabled),REALTIME_HUB:{idFromName:n=>n,get:()=>({async publish(topic){published.push(topic);if(fail)throw Error("offline");}})},DB:{
 prepare(sql){return {bind(){return this;},async first(){return sql.includes("FROM radio_state")?{current_queue_id:1,video_id:"abcdefghijk",started_at:123}:{id:2,video_id:"lmnopqrstuv"};},async run(){return {meta:{changes}};}};},
 async batch(){if(batchFail)throw Error("database failure");}
 }};
 const request=new Request("https://example.test/api/radio/advance",{method:"POST",body:JSON.stringify({videoId:"abcdefghijk",startedAt:stale?124:123})});
 const response=await handleRadioQueue(request,env,new URL(request.url),async()=>{},undefined,{waitUntil(p){pending.push(p);}});
 await Promise.all(pending);
 return {status:response.status,body:await response.json(),published};
}
test("successful advance publishes only public radio topic",async()=>{assert.deepEqual(await advance(),{status:200,body:{success:true},published:["radio"]});});
test("stale and conflicting advances never publish",async()=>{for(const options of [{stale:true},{changes:0}]){const r=await advance(options);assert.equal(r.status,409);assert.deepEqual(r.published,[]);}});
test("notification failure preserves successful response",async()=>{const r=await advance({fail:true});assert.equal(r.status,200);assert.deepEqual(r.body,{success:true});});
test("disabled realtime and failed database batch never publish",async()=>{const disabled=await advance({enabled:false});assert.equal(disabled.status,200);assert.deepEqual(disabled.published,[]);const failed=await advance({batchFail:true});assert.equal(failed.status,500);assert.deepEqual(failed.published,[]);});
