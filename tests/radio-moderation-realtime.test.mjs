import test from "node:test";
import assert from "node:assert/strict";
import {handleRadioModeration} from "../src/routes/radio-moderation.mjs";
async function remove({authorized=true,id=1,fail=false,enabled=true,dbFail=false}={}){
 const topics=[],jobs=[];
 const env={REALTIME_ENABLED:String(enabled),REALTIME_HUB:{idFromName:n=>n,get:()=>({async publish(t){topics.push(t);if(fail)throw Error("offline");}})},DB:{prepare(sql){return {bind(){return this;},async first(){return {token_hash:"fixture"};},async run(){if(dbFail)throw Error("database failure");return {meta:{changes:1}};}};}}};
 const url=new URL("https://example.test/api/radio/admin");
 const req=new Request(url,{method:"DELETE",headers:authorized?{Cookie:"__Host-admin_session=fixture"}:{},body:JSON.stringify({id})});
 const res=await handleRadioModeration(req,env,url,async()=>{},{waitUntil(p){jobs.push(p);}});
 await Promise.all(jobs);
 return {status:res.status,body:await res.json(),topics};
}
test("authorized removal publishes only radio topic",async()=>assert.deepEqual(await remove(),{status:200,body:{success:true},topics:["radio"]}));
test("unauthorized or invalid removal never publishes",async()=>{for(const [opts,status] of [[{authorized:false},401],[{id:0},400]]){const r=await remove(opts);assert.equal(r.status,status);assert.deepEqual(r.topics,[]);}});
test("notification failure and disabled realtime preserve response",async()=>{for(const opts of [{fail:true},{enabled:false}]){const r=await remove(opts);assert.equal(r.status,200);assert.deepEqual(r.body,{success:true});assert.deepEqual(r.topics,opts.enabled===false?[]:["radio"]);}});
test("database failure never publishes",async()=>{const r=await remove({dbFail:true});assert.equal(r.status,500);assert.deepEqual(r.topics,[]);});
