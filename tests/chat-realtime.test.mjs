import test from "node:test";
import assert from "node:assert/strict";
import {handleChat} from "../src/routes/chat.mjs";
const url=new URL("https://example.test/api/chat");
function fixture({changes=1,fail=false}={}){
 const topics=[],jobs=[];
 const env={REALTIME_ENABLED:"true",DB:{prepare(sql){return {bind(){return this;},async first(){return {token_hash:"fixture"};},async run(){return {meta:{changes}};}};}},REALTIME_HUB:{idFromName:n=>n,get:()=>({async publish(topic){topics.push(topic);if(fail)throw Error("offline");}})}};
 const ctx={waitUntil(p){jobs.push(p);}};
 async function call(method,body,authorized=true,context=ctx){
  const r=await handleChat(new Request(url,{method,headers:{"Content-Type":"application/json",...(authorized?{Cookie:"__Host-admin_session=fixture"}:{})},body:JSON.stringify(body)}),env,url,context);
  await Promise.all(jobs);return r;
 }
 return {env,topics,jobs,call};
}
test("successful chat mutations publish only the public topic",async()=>{
 const f=fixture();
 for(const [method,body,expected] of [["POST",{content:"hello"},{success:true}],["DELETE",{id:1},{success:true,deleted:1}],["DELETE",{all:true},{success:true,deleted:"all"}]]){
  const r=await f.call(method,body);assert.equal(r.status,200);assert.deepEqual(await r.json(),expected);
 }
 assert.deepEqual(f.topics,["chat","chat","chat"]);
});
test("failed and unauthorized mutations never publish",async()=>{
 const f=fixture({changes:0});
 assert.equal((await f.call("POST",{content:"hello"})).status,429);
 assert.equal((await f.call("DELETE",{id:1})).status,404);
 assert.equal((await f.call("POST",{content:" "})).status,400);
 assert.equal((await f.call("DELETE",{all:true},false)).status,401);
 assert.deepEqual(f.topics,[]);
});
test("publication failure and absent binding preserve successful API response",async()=>{
 const f=fixture({fail:true});
 assert.deepEqual(await (await f.call("POST",{content:"hello"})).json(),{success:true});
 delete f.env.REALTIME_HUB;
 assert.deepEqual(await (await f.call("POST",{content:"hello"})).json(),{success:true});
 assert.equal(f.jobs.length,1);
});

test("disabled realtime preserves chat response without a publication",async()=>{
 const f=fixture();f.env.REALTIME_ENABLED="false";
 assert.deepEqual(await (await f.call("POST",{content:"hello"})).json(),{success:true});
 assert.deepEqual(f.topics,[]);assert.deepEqual(f.jobs,[]);
});
