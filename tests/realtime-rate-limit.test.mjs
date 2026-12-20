import test from "node:test";
import assert from "node:assert/strict";
import {connectRealtime} from "../src/realtime/adapter.mjs";
const request=(ip="192.0.2.1")=>new Request("https://example.test/api/realtime",{headers:{Upgrade:"websocket",Origin:"https://example.test",...(ip?{"CF-Connecting-IP":ip}:{})}});
function fixture(success=true){
 const calls=[];
 const env={REALTIME_ENABLED:"true",REALTIME_CONNECT_LIMITER:{async limit({key}){calls.push(key);return {success};}},REALTIME_HUB:{idFromName:n=>n,get:()=>({fetch:async()=>{calls.push("hub");return new Response("mock");}})}};
 return {env,calls};
}
test("allowed connection reaches hub only after edge limit check",async()=>{
 const f=fixture();assert.equal((await connectRealtime(request(),f.env)).status,200);assert.deepEqual(f.calls,["192.0.2.1","hub"]);
});
test("rate limited connection never reaches hub",async()=>{
 const f=fixture(false);const r=await connectRealtime(request(),f.env);assert.equal(r.status,429);assert.equal(r.headers.get("Retry-After"),"60");assert.deepEqual(f.calls,["192.0.2.1"]);
});
test("enabled endpoint fails closed without limiter or edge identity",async()=>{
 const f=fixture();assert.equal((await connectRealtime(request(""),f.env)).status,503);delete f.env.REALTIME_CONNECT_LIMITER;assert.equal((await connectRealtime(request(),f.env)).status,503);assert.deepEqual(f.calls,[]);
});
test("limiter failure does not reach hub",async()=>{
 const f=fixture();f.env.REALTIME_CONNECT_LIMITER.limit=async()=>{throw Error("offline");};assert.equal((await connectRealtime(request(),f.env)).status,503);assert.deepEqual(f.calls,[]);
});
