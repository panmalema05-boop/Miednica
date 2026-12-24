import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('async function autoAdvance(){'),source.indexOf(' window.onYouTubeIframeAPIReady'));
for(const scenario of ['fresh','stale','no-flight','failure','lock-denied']){
 test('auto advance '+scenario,async()=>{
  const track={video_id:'abcdefghijk',started_at:123};
  let posts=0,reads=0;
  const state={state:track};
  const context={state,window:{YT:{PlayerState:{ENDED:0,PLAYING:1}},OSRS_A8_REQUEST_REDUCTION_ENABLED:true,navigator:scenario==='lock-denied'?{locks:{request:async(k,o,fn)=>fn(null)}}:{}},player:{},userEnabled:true,currentVideo:track.video_id,currentStarted:123,OSRS_RADIO_PLAYBACK:{ended:()=>true},advanceKey:null,advanceRetryAt:0,advanceConfirmed:false,advanceFailures:0,advanceInFlight:false,AbortSignal,console:{warn(){}},radioFetch:async()=>{posts++;return {ok:scenario!=='failure',status:scenario==='failure'?500:200,json:async()=>({success:scenario!=='failure'})}},refresh:async()=>{reads++;state.state={video_id:'next',started_at:456}},radioRefreshFlight:null};
  context.YT=context.window.YT;
  if(scenario==='fresh'||scenario==='stale')context.radioRefreshFlight={then(resolve){if(scenario==='fresh')state.state={video_id:'next',started_at:456};resolve();}};
  vm.createContext(context);
  await vm.runInContext(code+'\nautoAdvance()',context);
  assert.equal(posts,scenario==='lock-denied'?0:1);
  assert.equal(reads,['fresh','lock-denied'].includes(scenario)?0:1);
  assert.equal(context.advanceInFlight,false);
 });
}
