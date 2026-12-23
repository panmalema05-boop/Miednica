import test from "node:test";
import assert from "node:assert/strict";
import {readPluginRadioSession,readPluginRadioTrack} from "../src/realtime/plugin-radio-read.mjs";
test("session adapter passes token only to authoritative handler and strips extra fields",async()=>{
 const token="a".repeat(40);
 const result=await readPluginRadioSession({},token,async(req,env,url)=>{
 assert.equal(url.pathname,"/api/radio/plugin/status");
 assert.deepEqual(await req.json(),{token});
 return Response.json({paired:true,active:true,videoId:"abcdefghijk",startedAt:1,token,clientId:"private"});
 });
 assert.deepEqual(result,{paired:true,active:true,videoId:"abcdefghijk",startedAt:1});
});
test("unpaired response never exposes playback identity",async()=>{
 assert.deepEqual(await readPluginRadioSession({},"a".repeat(40),async()=>Response.json({paired:false,active:true,videoId:"private",startedAt:1})),{paired:false,active:false,videoId:null,startedAt:null});
});
test("track adapter preserves authoritative response and rejects incomplete data",async()=>{
 const track={videoId:null,title:"",startedAt:null,playing:false};
 assert.deepEqual(await readPluginRadioTrack({},null,async()=>Response.json(track)),track);
 await assert.rejects(readPluginRadioTrack({},null,async()=>Response.json({playing:false})));
 await assert.rejects(readPluginRadioSession({},"a".repeat(40),async()=>new Response(null,{status:503})));
});

test("shared public track read scales across simultaneous clients and expires",async()=>{
 const {createSharedPluginTrackRead}=await import("../src/realtime/plugin-radio-read.mjs");
 for(const n of [1,5,10,25,50,100]){
  let now=0,calls=0;
  const read=createSharedPluginTrackRead(async()=>({videoId:String(++calls)}),()=>now);
  const values=await Promise.all(Array.from({length:n},()=>read()));
  assert.equal(calls,1);assert.ok(values.every(v=>v.videoId==="1"));
  now=999;assert.equal((await read()).videoId,"1");
  now=1000;assert.equal((await read()).videoId,"2");
 }
});
test("shared public track failure is not cached",async()=>{
 const {createSharedPluginTrackRead}=await import("../src/realtime/plugin-radio-read.mjs");
 let calls=0;
 const read=createSharedPluginTrackRead(async()=>{if(++calls===1)throw Error("D1");return {videoId:"new"};});
 const results=await Promise.allSettled([read(),read()]);
 assert.ok(results.every(x=>x.status==="rejected"));assert.equal(calls,1);
 assert.equal((await read()).videoId,"new");assert.equal(calls,2);
});
