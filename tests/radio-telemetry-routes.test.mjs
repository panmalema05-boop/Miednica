import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRadioTelemetry} from '../src/routes/radio-telemetry.mjs';
test('track progress rejects foreign origin and invalid data',async()=>{
 const url=new URL('https://example.test/api/radio/plugin/track-progress');
 const req=origin=>new Request(url,{method:'POST',headers:{Origin:origin},body:'{}'});
 assert.equal((await handleRadioTelemetry(req('https://other.test'),{},url)).status,403);
 assert.equal((await handleRadioTelemetry(req(url.origin),{},url)).status,400);
});
test('current track and listener cursor retain empty-state contracts',async()=>{
 const env={DB:{prepare:()=>({run:async()=>{},first:async()=>null})}};
 const url=new URL('https://example.test/api/radio/plugin/current-track');
 const r=await handleRadioTelemetry(new Request(url),env,url);
 assert.deepEqual(await r.json(),{videoId:null,startedAt:null,title:null,duration:null,currentTime:0,playing:false,progressUpdatedAt:null});
 const cursor=new URL('https://example.test/api/radio/plugin/listener-events?after=-1');
 assert.deepEqual(await (await handleRadioTelemetry(new Request(cursor),env,cursor)).json(),{events:[],cursor:0});
});
