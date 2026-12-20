import test from "node:test";
import assert from "node:assert/strict";
import {handleRadioSkip} from "../src/routes/radio-skip.mjs";
import {handleQueueSkip} from "../src/routes/radio-queue-skip.mjs";
const clientId="abcdefghijklmnop",videoId="abcdefghijk",startedAt=123;
async function vote(kind,{fail=false,invalid=false,enabled=true}={}){
 const published=[],pending=[];
 const env={REALTIME_ENABLED:String(enabled),REALTIME_HUB:{idFromName:n=>n,get:()=>({async publish(t){published.push(t);if(fail)throw Error("offline");}})},DB:{prepare(sql){return {bind(){return this;},async run(){return {meta:{changes:1}};},async first(){
 if(sql.includes("AS listeners"))return {listeners:2,votes:1};
 if(sql.includes("radio_plugin_pairings")||sql.includes("FROM radio_listeners"))return {client_id:clientId};
 if(sql.includes("FROM radio_state"))return {current_queue_id:1,video_id:videoId,started_at:startedAt};
 if(sql.includes("FROM radio_queue"))return {id:2};
 throw Error("Unexpected SQL "+sql);
 }};}}};
 const path=kind==="queue"?"/api/radio/queue-skip":kind==="plugin"?"/api/radio/plugin/skip":"/api/radio/skip";
 const body={clientId:invalid?"bad":clientId,videoId,startedAt,queueId:2,token:invalid?"bad":"a".repeat(48)};
 const req=new Request("https://example.test"+path,{method:"POST",body:JSON.stringify(body)});
 const ctx={waitUntil(p){pending.push(p);}};
 const res=kind==="queue"?await handleQueueSkip(req,env,new URL(req.url),ctx):await handleRadioSkip(req,env,new URL(req.url),async()=>{},ctx);
 await Promise.all(pending);
 return {status:res.status,body:await res.json(),published};
}
for(const kind of ["queue","browser","plugin"]){
 test(kind+" vote preserves response and publishes public topic",async()=>{
 const expected={success:true,votes:1,listeners:2,[kind==="queue"?"removed":"skipped"]:false};
 for(const options of [{},{fail:true},{enabled:false}]){
 const r=await vote(kind,options);assert.equal(r.status,200);assert.deepEqual(r.body,expected);assert.deepEqual(r.published,options.enabled===false?[]:["radio"]);
 }
 });
 test(kind+" invalid vote never publishes",async()=>{const r=await vote(kind,{invalid:true});assert.equal(r.status,400);assert.deepEqual(r.published,[]);});
}
