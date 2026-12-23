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
