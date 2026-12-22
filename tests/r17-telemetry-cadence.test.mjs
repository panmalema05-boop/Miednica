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
