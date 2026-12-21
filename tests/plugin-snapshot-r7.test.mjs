import test from "node:test";
import assert from "node:assert/strict";
import {handlePluginSnapshot} from "../src/routes/plugin-snapshot.mjs";
const url=new URL("https://example.test/api/radio/plugin/snapshot");
const token="a".repeat(48);
const base={token,status:true,track:true,skip:true,videoId:"abcdefghijk",startedAt:123,nick:"Test"};
const enabled={RADIO_PLUGIN_SNAPSHOT_ENABLED:"true"};
function req(body){return new Request(url,{method:"POST",body:JSON.stringify(body)});}
function mocks(status={paired:true,active:true}){
 const seen=[];
 const handlers={status:async(r)=>{seen.push([new URL(r.url).pathname,await r.json()]);return Response.json(status);},
 track:async(r)=>{seen.push([new URL(r.url).pathname]);return Response.json({videoId:base.videoId,title:"Song",startedAt:123});},
 skip:async(r)=>{seen.push([new URL(r.url).pathname,await r.json()]);return Response.json({active:true,votes:1,listeners:2,voted:true});}};
 return {seen,handlers};
}
test("one request dispatches exactly three existing reads with token and track identity",async()=>{
 const {seen,handlers}=mocks(); const r=await handlePluginSnapshot(req(base),enabled,url,null,null,handlers);
 assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"no-store");
 const b=await r.json();assert.equal(b.version,1);assert.equal(b.skip.voted,true);assert.equal(b.track.title,"Song");
 assert.deepEqual(seen.map(x=>x[0]),["/api/radio/plugin/status","/api/radio/plugin/current-track","/api/radio/plugin/skip-status"]);
 assert.equal(seen[0][1].token,token);assert.equal(seen[2][1].startedAt,123);
});
test("status only, revoked token and disabled flag",async()=>{
 const {seen,handlers}=mocks({paired:false,active:false});
 assert.equal((await handlePluginSnapshot(req(base),{},url,null,null,handlers)).status,404);assert.equal(seen.length,0);
 const b=await (await handlePluginSnapshot(req(base),enabled,url,null,null,handlers)).json();
 assert.equal(b.status.paired,false);assert.equal(b.skip.active,false);assert.equal(seen.length,2);
 seen.length=0;await handlePluginSnapshot(req({...base,track:false,skip:false}),enabled,url,null,null,handlers);assert.equal(seen.length,1);
});
test("invalid inputs and failed component never result in successful snapshot",async()=>{
 const {seen,handlers}=mocks();
 assert.equal((await handlePluginSnapshot(req({...base,token:"bad"}),enabled,url,null,null,handlers)).status,400);assert.equal(seen.length,0);
 handlers.skip=async()=>new Response(null,{status:500});
 assert.equal((await handlePluginSnapshot(req(base),enabled,url,null,null,handlers)).status,503);
});
