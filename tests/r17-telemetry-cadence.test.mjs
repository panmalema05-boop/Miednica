import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/js/radio-telemetry.js',import.meta.url),'utf8');
async function scenario(slow){
 let now=100000, playing=true, offset=0, calls=0;
 const ctx=vm.createContext({window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true,OSRS_TELEMETRY_FIFTEEN_SECONDS_ENABLED:slow},Date:{now:()=>now},AbortController,setTimeout,clearTimeout,Promise});
 vm.runInContext(source+'\n globalThis.report=OSRS_RADIO_TELEMETRY.report;',ctx);
 const player={getVideoData:()=>({video_id:'abcdefghijk'}),getDuration:()=>3600,getCurrentTime:()=> (now-100000)/1000+offset,getPlayerState:()=>playing?1:2};
 const tick=async()=>{ctx.report({player,track:{video_id:'abcdefghijk',started_at:1000},playingState:()=>1,send:async()=>{calls++;return {ok:true};}});await new Promise(r=>setImmediate(r));};
 for(let i=0;i<60;i++){now=100000+i*1000;await tick();}
 assert.equal(calls,slow?4:12);
 let prior=calls;playing=false;now+=1000;await tick();assert.equal(calls,prior+1);
 prior=calls;playing=true;now+=1000;await tick();assert.equal(calls,prior+1);
 prior=calls;offset+=20;now+=1000;await tick();assert.equal(calls,prior+1);
}
test('R17 stable playback cadence, pause, resume and seek',async()=>{await scenario(false);await scenario(true);});

test('R17 independent browser contexts: measured synthetic HTTPS counts for 1/5/10/25 clients',async()=>{
 for(const n of [1,5,10,25]){
  const counts=[];
  for(const slow of [false,true]){
   let now=100000,calls=0;
   const contexts=Array.from({length:n},()=>{
    const ctx=vm.createContext({window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true,OSRS_TELEMETRY_FIFTEEN_SECONDS_ENABLED:slow},Date:{now:()=>now},AbortController,setTimeout,clearTimeout,Promise});
    vm.runInContext(source+'\n globalThis.report=OSRS_RADIO_TELEMETRY.report;',ctx);return ctx;
   });
   const player={getVideoData:()=>({video_id:'abcdefghijk'}),getDuration:()=>3600,getCurrentTime:()=>(now-100000)/1000,getPlayerState:()=>1};
   for(let i=0;i<60;i++){
    now=100000+i*1000;
    for(const ctx of contexts)ctx.report({player,track:{video_id:'abcdefghijk',started_at:1000},playingState:()=>1,send:async()=>{calls++;return {ok:true};}});
    await new Promise(r=>setImmediate(r));
   }
   assert.equal(calls,n*(slow?4:12));counts.push(calls);
  }
  console.log('R17_SYNTHETIC_CLIENTS',n,'before',counts[0],'after',counts[1]);
 }
});

test('R17 shared reporter lease suppresses standby HTTPS and expires safely',async()=>{
 let now=100000,calls=0;
 const ctx=vm.createContext({window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_WS_ENABLED:true,OSRS_TELEMETRY_FIFTEEN_SECONDS_ENABLED:true},Date:{now:()=>now},AbortController,setTimeout,clearTimeout,Promise});
 vm.runInContext(source+'\n globalThis.telemetry=OSRS_RADIO_TELEMETRY;',ctx);
 const track={video_id:'abcdefghijk',started_at:1000};
 const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>3600,getCurrentTime:()=>(now-100000)/1000,getPlayerState:()=>1};
 const tick=async()=>{ctx.telemetry.report({player,track,playingState:()=>1,reporterId:'standby-reporter',send:async()=>{calls++;return {ok:true,clone:()=>({json:async()=>({reporter:true})})};}});await new Promise(r=>setImmediate(r));};
 ctx.telemetry.observeLease({videoId:track.video_id,startedAt:1000,expiresAt:130000},track,now);
 for(let i=0;i<30;i++){now=100000+i*1000;await tick();}
 assert.equal(calls,0);
 now=130000;await tick();assert.equal(calls,1);
 now=131000;await tick();assert.equal(calls,1);
 now=145000;await tick();assert.equal(calls,2);
});
