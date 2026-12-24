import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/js/radio-telemetry.js',import.meta.url),'utf8');
async function simulate(mode){
 let now=100000,playing=true,enabled=true;
 const calls=[];
 const context=vm.createContext({window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true},Date:{now:()=>now},setTimeout:()=>1,clearTimeout:()=>{},AbortController});
 const api=vm.runInContext(source+'\nOSRS_RADIO_TELEMETRY',context);
 const track={video_id:'abcdefghijk',started_at:1};
 const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>200,getCurrentTime:()=>(now-100000)/1000,getPlayerState:()=>playing?1:2};
 for(let t=0;t<60;t++){
  now=100000+t*1000;
  if(mode==='disable'&&t===1){playing=false;enabled=false;}
  if(mode==='disable-lag'&&t===1)enabled=false;
  if(mode==='disable-lag'&&t===3)playing=false;
  api.report({player,track,playingState:()=>1,reporterId:'test',enabled,send:async()=>{calls.push(t);return {ok:mode!=='failure',clone:()=>({json:async()=>mode==='standby'?{reporter:false,retryAfterMs:22000}:{reporter:true,...(mode==='old'?{}:{leaseMs:22000})}})};}});
  for(let i=0;i<30;i++)await Promise.resolve();
 }
 return calls;
}
for(const [mode,expected] of Object.entries({old:[0,5,10,15,20,25,30,35,40,45,50,55],owner:[0,15,30,45],standby:[0,22,44],failure:[0,5,15,35],disable:[0,1],'disable-lag':[0,3]})){
 test('R27 telemetry '+mode,async()=>assert.deepEqual(await simulate(mode),expected));
}

const pollingSource=readFileSync(new URL('../public/js/realtime-polling.js',import.meta.url),'utf8');
test('R31 active radio reconciliation: healthy versus disconnected minute',async()=>{
 for(const healthy of [true,false]){
  let now=0,id=0;const timers=new Map(),calls=[];
  const window={setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout(key){timers.delete(key);}};
  vm.runInNewContext(pollingSource,{window});
  const poll=window.OSRS_REALTIME_POLLING.create({refresh:async()=>{calls.push(now);return true;},fallbackMs:5000,healthyMs:60000,retryOnError:true});
  poll.setAvailable(healthy);poll.start();
  for(let t=0;t<60000;t+=1000){now=t;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}for(let i=0;i<10;i++)await Promise.resolve();}
  poll.stop();
  assert.equal(calls.length,healthy?1:12);
 }
});

test('R31b coalesces periodic presence but preserves explicit and new generation requests',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('let activePresenceFlight=null;');
 const end=source.indexOf('async function performListenerPresence',start);
 assert.ok(start>=0&&end>start);
 const context=vm.createContext({});
 const api=vm.runInContext(`let presenceGeneration=0,userEnabled=true;const calls=[];function performListenerPresence(periodic,explicit){return new Promise(resolve=>calls.push({periodic,explicit,resolve}));}`+source.slice(start,end)+`;({reportListenerPresence,calls,next:()=>presenceGeneration++,disable:()=>{userEnabled=false;presenceGeneration++;}})`,context);
 const first=api.reportListenerPresence(true),second=api.reportListenerPresence(true);
 assert.equal(api.calls.length,1);
 const explicit=api.reportListenerPresence(false,true);
 assert.equal(api.calls.length,2);
 api.next();const next=api.reportListenerPresence(true);
 assert.equal(api.calls.length,3);
 api.calls[0].resolve(true);await first;await second;
 const joined=api.reportListenerPresence(true);assert.equal(api.calls.length,3);
 api.disable();const disabled=api.reportListenerPresence(false,true);assert.equal(api.calls.length,4);
 for(const call of api.calls)call.resolve(true);
 await Promise.all([explicit,next,joined,disabled]);
});

test('R32 combined steady playback budget for telemetry and reconciliation',async()=>{
 const telemetry=await simulate('owner');
 for(const healthy of [true,false]){
  let now=0,id=0;const timers=new Map(),calls=[];
  const window={setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout(key){timers.delete(key);}};
  vm.runInNewContext(pollingSource,{window});
  const poll=window.OSRS_REALTIME_POLLING.create({refresh:async()=>{calls.push(now);return true;},fallbackMs:5000,healthyMs:60000,retryOnError:true});
  poll.setAvailable(healthy);poll.start();
  for(let t=0;t<60000;t+=1000){now=t;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}for(let i=0;i<10;i++)await Promise.resolve();}
  poll.stop();
  const total=telemetry.length+calls.length;
  assert.equal(total,healthy?5:16);
  console.log('R32 partial HTTP budget',JSON.stringify({healthy,telemetry:telemetry.length,reconciliation:calls.length,total}));
 }
});

test('R32b authorization event scheduler steady minute budget',async()=>{
 const source=readFileSync(new URL('../public/js/admin-status.js',import.meta.url),'utf8');
 for(const healthy of [true,false]){
  let now=0,id=0;const timers=new Map(),calls=[];
  const doc={hidden:false,addEventListener(){},removeEventListener(){}};
  const window={document:doc,BroadcastChannel:class{close(){}},setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout(key){timers.delete(key);}};
  vm.runInNewContext(source,{window,Date:{now:()=>now}});
  const poll=window.OSRS_ADMIN_STATUS.createEventPoller({refresh:async()=>{calls.push(now);return {ok:true,privileged:false,expiresIn:0};}});
  poll.setAvailable(healthy);poll.start();
  for(let t=0;t<120000;t+=1000){now=t;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}for(let i=0;i<10;i++)await Promise.resolve();}
  poll.stop();
  assert.equal(calls.filter(t=>t>=60000).length,healthy?0:1);
 }
});

test('R32c active presence uses websocket acknowledgement before HTTP fallback',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('const send=async enabled=>{',source.indexOf('async function performListenerPresence'));
 const end=source.indexOf('let d;',start);
 assert.ok(start>=0&&end>start);
 for(const healthy of [true,false]){
  let http=0,ws=0;
  const context={generation:0,presenceGeneration:0,attempt:1,presenceAttempt:1,periodic:true,explicit:false,userEnabled:true,listenerClientId:'test',lastConfirmedEnabledAt:null,window:{OSRS_PRESENCE_WS_ENABLED:true},radioRealtime:{refreshPresence:async()=>{ws++;return healthy?{success:true,count:1}:null;}},updateBrowserTabPresence:()=>true,OSRS_RADIO_PRESENCE:{canResume:()=>false},radioFetch:async()=>{http++;return {ok:true,json:async()=>({success:true,count:1})};}};
  const send=vm.runInNewContext(source.slice(start,end)+';send',context);
  for(let t=0;t<60;t+=15)assert.equal((await send(true)).success,true);
  assert.equal(ws,4);assert.equal(http,healthy?0:4);
 }
});

test('R32d failed background refresh is bounded and manual refresh bypasses cooldown',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('function refresh(background=false)');
 const end=source.indexOf('let reorderInFlight',start);
 assert.ok(start>=0&&end>start);
 let now=0,calls=0;
 const context={radioRefreshFlight:null,window:{OSRS_A8_REQUEST_REDUCTION_ENABLED:true},Date:{now:()=>now},AbortSignal,userEnabled:true,refreshFailures:0,refreshFailedAt:0,refreshInFlight:false,refreshPendingA8:false,refreshPendingManual:false,listenerClientId:'test',radioFetch:async()=>{calls++;throw Error('offline');},feedback(){}};
 const refresh=vm.runInNewContext(source.slice(start,end)+';refresh',context);
 for(let t=0;t<60;t++){now=t*1000;await refresh(true);}
 assert.equal(calls,5); // t=0,3,9,21,45; next at 69 seconds
 await refresh(false);assert.equal(calls,6);
 now=0;await refresh(true);assert.equal(calls,7); // clock rollback must not freeze reconciliation
});

test('R36 advance skips reconciliation when track already changed even after failed POST',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('let advanceInFlight=false');
 const end=source.indexOf('window.onYouTubeIframeAPIReady',start);
 assert.ok(start>=0&&end>start);
 for(const scenario of ['changed','unchanged','failed','stale','failed-changed','failed-empty']){
  let posts=0,reads=0;
  const state={state:{video_id:'old',started_at:1}};
  const YT={PlayerState:{ENDED:0,PLAYING:1}};
  const context={state,window:{YT},YT,player:{},userEnabled:true,currentVideo:'old',currentStarted:1,OSRS_RADIO_PLAYBACK:{ended:()=>true},AbortSignal,console:{warn(){}},refresh:async()=>{reads++;},radioFetch:async()=>{posts++;if(scenario==='changed'||scenario==='stale')state.state={video_id:'new',started_at:2};if(scenario==='failed-changed')state.state={video_id:'new',started_at:2};if(scenario==='failed-empty')state.state=null;if(scenario.startsWith('failed'))throw Error('offline');return {ok:scenario!=='stale',status:scenario==='stale'?409:200,json:async()=>scenario==='stale'?{stale:true}:{success:true}};}};
  const advance=vm.runInNewContext(source.slice(start,end)+';autoAdvance',context);
  await advance();
  assert.equal(posts,1);
  assert.equal(reads,['changed','stale','failed-changed','failed-empty'].includes(scenario)?0:1);
 }
});

test('R34 startup preserves legacy refresh and authorization without duplicate realtime snapshot',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('const initialRealtimePolling=');
 const end=source.indexOf('// Opt-in only:',start);
 assert.ok(start>=0&&end>start);
 for(const realtime of [true,false])for(const eventAuth of [true,false]){
  let balances=0,auth=0,reads=0;
  const context={window:{OSRS_REALTIME_RADIO_ENABLED:realtime,OSRS_REALTIME:{},OSRS_REALTIME_POLLING:{}},eventAuth,refreshClueBalance:async()=>{balances++;},refreshAdmin:async()=>{auth++;},refresh:async()=>{reads++;}};
  await vm.runInNewContext(source.slice(start,end),context);
  assert.equal(balances,1);assert.equal(auth,eventAuth?0:1);assert.equal(reads,realtime?0:1);
 }
});

test('R35 diagnostics expose only static endpoint names, never arbitrary path identifiers',()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const line=source.split('\n').find(line=>line.includes('const key=/^'));
 assert.ok(line);
 const classify=pathname=>vm.runInNewContext(line+';key',{url:{pathname}});
 for(const path of ['/api/boss-week','/api/clan/achievements','/api/discord/calendar','/api/discord/events','/api/chat','/api/ge-prices','/api/radio/plugin/track-progress'])assert.equal(classify(path),path);
 for(const path of ['/api/clan/private-user','/api/chat/123','/api/unknown','/api/discord/events/secret'])assert.equal(classify(path),'other-api');
});

test('R77 visibility recovery respects active and inactive snapshot freshness',()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const line=source.split('\n').find(line=>line.includes('Date.now()-lastRadioSnapshotAt>=(userEnabled&&!radioRealtimeAvailable?5000:60000)'));
 assert.ok(line);
 for(const [userEnabled,refreshFailures,age,hidden,expected,refreshInFlight=false,radioRealtimeAvailable=false] of [[true,0,5000,false,0,false,true],[true,0,59999,false,0,false,true],[true,0,60000,false,1,false,true],[true,1,100,false,1,false,true],[true,0,4999,false,0],[true,0,5000,false,1],[true,1,100,false,1],[false,0,100,false,0],[false,0,59999,false,0],[false,0,60000,false,1],[false,1,100,false,1],[false,0,-100,false,1],[false,0,60000,false,0,true],[true,0,6000,true,0],[true,0,6000,false,0,true],[true,0,-100,false,1]]){
  let calls=0,handler;
  const context={window:{OSRS_A8_REQUEST_REDUCTION_ENABLED:true},document:{hidden,addEventListener:(name,fn)=>{handler=fn;}},userEnabled,radioRealtimeAvailable,refreshFailures,refreshInFlight,lastRadioSnapshotAt:10000-age,Date:{now:()=>10000},polling:{invalidate:()=>calls++}};
  vm.runInNewContext(line,context);handler();assert.equal(calls,expected);
 }
});

test('R40 disconnect reuses running radio reconciliation without losing push invalidation',async()=>{
 for(const reuse of [true,false])for(const invalidate of [true,false]){
  const calls=[],timers=new Map();let id=0;
  const window={setTimeout(fn,ms){timers.set(++id,{fn,ms});return id;},clearTimeout(key){timers.delete(key);}};
  vm.runInNewContext(pollingSource,{window});
  const poll=window.OSRS_REALTIME_POLLING.create({refresh:()=>new Promise(resolve=>calls.push(resolve)),fallbackMs:5000,healthyMs:60000,retryOnError:true,reuseInFlightOnDisconnect:reuse});
  poll.setAvailable(true);poll.start();poll.setAvailable(false);
  if(invalidate)poll.invalidate();
  assert.equal(calls.length,1);calls[0](true);
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls.length,reuse&&!invalidate?1:2);
  if(calls.length===2){calls[1](true);for(let i=0;i<10;i++)await Promise.resolve();}
  assert.equal([...timers.values()][0].ms,5000);
  poll.stop();
 }
});

test('R41 concurrent tabs send one advance POST and no redundant follower GET',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('let advanceInFlight=false'),end=source.indexOf('window.onYouTubeIframeAPIReady',start);
 let held=false,posts=0,reads=0,release;
 const locks={async request(key,options,fn){assert.equal(options.ifAvailable,true);if(held)return fn(null);held=true;try{return await fn({});}finally{held=false;}}};
 const make=()=>{const state={state:{video_id:'old',started_at:1}},YT={PlayerState:{ENDED:0,PLAYING:1}};return vm.runInNewContext(source.slice(start,end)+';autoAdvance',{state,window:{YT,navigator:{locks}},YT,player:{},userEnabled:true,currentVideo:'old',currentStarted:1,OSRS_RADIO_PLAYBACK:{ended:()=>true},AbortSignal,console:{warn(){}},refresh:async()=>{reads++;},radioFetch:async()=>{posts++;await new Promise(resolve=>release=resolve);state.state={video_id:'new',started_at:2};return {ok:true,json:async()=>({success:true})};}});};
 const tabs=Array.from({length:25},make);
 const first=tabs[0]();await Promise.all(tabs.slice(1).map(advance=>advance()));
 assert.equal(posts,1);assert.equal(reads,0);release();await first;assert.equal(reads,0);
});

test('R41c track changed before lock callback prevents stale POST and GET',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('let advanceInFlight=false'),end=source.indexOf('window.onYouTubeIframeAPIReady',start);
 const state={state:{video_id:'old',started_at:1}},YT={PlayerState:{ENDED:0,PLAYING:1}};
 let posts=0,reads=0;
 const locks={async request(key,options,fn){state.state={video_id:'new',started_at:2};return fn({});}};
 const advance=vm.runInNewContext(source.slice(start,end)+';autoAdvance',{state,window:{YT,navigator:{locks}},YT,player:{},userEnabled:true,currentVideo:'old',currentStarted:1,OSRS_RADIO_PLAYBACK:{ended:()=>true},AbortSignal,console:{warn(){}},refresh:async()=>{reads++;},radioFetch:async()=>{posts++;return {ok:true,json:async()=>({success:true})};}});
 await advance();assert.equal(posts,0);assert.equal(reads,0);
});

test('R42 contention retries are spread but initial advance remains immediate',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('let advanceInFlight=false'),end=source.indexOf('window.onYouTubeIframeAPIReady',start);
 for(const random of [0,0.999]){
  let now=10000,posts=0,reads=0,attempts=0;
  const state={state:{video_id:'old',started_at:1}},YT={PlayerState:{ENDED:0,PLAYING:1}};
  const locks={async request(key,options,fn){attempts++;return fn(attempts===1?null:{});}};
  const advance=vm.runInNewContext(source.slice(start,end)+';autoAdvance',{state,window:{YT,navigator:{locks}},YT,player:{},userEnabled:true,currentVideo:'old',currentStarted:1,OSRS_RADIO_PLAYBACK:{ended:()=>true},AbortSignal,Date:{now:()=>now},Math:{random:()=>random,floor:Math.floor,min:Math.min},console:{warn(){}},refresh:async()=>{reads++;},radioFetch:async()=>{posts++;state.state={video_id:'new',started_at:2};return {ok:true,json:async()=>({success:true})};}});
  await advance();assert.equal(attempts,1);assert.equal(posts,0);assert.equal(reads,0);
  now+=999+Math.floor(random*250);await advance();assert.equal(attempts,1);
  now++;await advance();assert.equal(attempts,2);assert.equal(posts,1);assert.equal(reads,0);
 }
});

test('R43 lock failure falls back only while the original track is current',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('let advanceInFlight=false'),end=source.indexOf('window.onYouTubeIframeAPIReady',start);
 for(const changed of [true,false]){
  const state={state:{video_id:'old',started_at:1}},YT={PlayerState:{ENDED:0,PLAYING:1}};
  let posts=0,reads=0;
  const locks={async request(){if(changed)state.state={video_id:'new',started_at:2};throw Error('lock unavailable');}};
  const advance=vm.runInNewContext(source.slice(start,end)+';autoAdvance',{state,window:{YT,navigator:{locks}},YT,player:{},userEnabled:true,currentVideo:'old',currentStarted:1,OSRS_RADIO_PLAYBACK:{ended:()=>true},AbortSignal,console:{warn(){}},refresh:async()=>{reads++;},radioFetch:async()=>{posts++;state.state={video_id:'new',started_at:2};return {ok:true,json:async()=>({success:true})};}});
  await advance();assert.equal(posts,changed?0:1);assert.equal(reads,0);
 }
});

test('R44 diagnostics attribute elapsed time to previous power and playback state',()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('let radioDiagnosticActiveMs='),end=source.indexOf('let radioDiagnosticStart=',start);
 let now=0;
 const api=vm.runInNewContext('let userEnabled=false,player={getPlayerState:()=>1};'+source.slice(start,end)+';({tick:radioDiagnosticTick,power:v=>{radioDiagnosticTick();userEnabled=v;radioDiagnosticTick();},totals:()=>[radioDiagnosticActiveMs,radioDiagnosticPlayingMs]})',{performance:{now:()=>now},window:{YT:{PlayerState:{PLAYING:1}}}});
 now=10000;api.power(true);now=40000;api.power(false);now=60000;api.tick();
 assert.deepEqual(Array.from(api.totals()),[30000,30000]);
});

test('R45 stale websocket presence fallback never sends obsolete HTTP',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('const send=async enabled=>{',source.indexOf('async function performListenerPresence')),end=source.indexOf('let d;',start);
 for(const changed of ['generation','attempt','none']){
  let http=0;
  const context={generation:0,presenceGeneration:0,attempt:1,presenceAttempt:1,periodic:true,explicit:false,userEnabled:true,listenerClientId:'test',lastConfirmedEnabledAt:null,window:{OSRS_PRESENCE_WS_ENABLED:true},radioRealtime:{refreshPresence:async()=>{if(changed==='generation')context.presenceGeneration++;if(changed==='attempt')context.presenceAttempt++;return null;}},updateBrowserTabPresence:()=>true,OSRS_RADIO_PRESENCE:{canResume:()=>false},radioFetch:async()=>{http++;return {ok:true,json:async()=>({success:true,count:1})};}};
  const send=vm.runInNewContext(source.slice(start,end)+';send',context);
  await send(true);assert.equal(http,changed==='none'?1:0);
 }
});

test('R46 obsolete queued presence operation skips both transports',async()=>{
 const source=readFileSync(new URL('../public/js/radio.js',import.meta.url),'utf8');
 const start=source.indexOf('const send=async enabled=>{',source.indexOf('async function performListenerPresence')),end=source.indexOf('let d;',start);
 for(const periodic of [true,false]){
  let calls=0;
  const context={generation:0,presenceGeneration:1,attempt:1,presenceAttempt:2,periodic,window:{OSRS_PRESENCE_WS_ENABLED:true},radioRealtime:{refreshPresence:async()=>{calls++;}},radioFetch:async()=>{calls++;}};
  const send=vm.runInNewContext(source.slice(start,end)+';send',context);
  assert.equal(await send(true),null);assert.equal(calls,0);
 }
});

test('R47 shared heartbeat reuses delayed successful response across tabs',async()=>{
 const source=readFileSync(new URL('../public/js/radio-presence.js',import.meta.url),'utf8');
 const api=vm.runInNewContext(source+';OSRS_RADIO_PRESENCE',{AbortController,setTimeout,clearTimeout});
 let now=0,calls=0;const map=new Map();
 const args={storage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)},locks:{request:async(k,o,fn)=>fn({})},key:'heartbeat',clock:()=>now,readEnabled:()=>true,send:async()=>{calls++;now+=4000;return {success:true,count:1};}};
 await api.reportSharedHeartbeat(args);now=15000;await api.reportSharedHeartbeat(args);assert.equal(calls,1);
 now=19000;await api.reportSharedHeartbeat(args);assert.equal(calls,2);
});

test('R48 delayed telemetry acknowledgement extends cross-tab reuse without shifting playback sample',async()=>{
 const source=readFileSync(new URL('../public/js/radio-telemetry.js',import.meta.url),'utf8');
 let now=0,calls=0;const map=new Map();
 const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
 const report=vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}});
 const sample={id:'track',startedAt:1,playing:true,duration:100,currentTime:10,at:0,leased:false,ownsTrack:false};
 const send=async()=>{calls++;now+=4000;return {ok:true};};
 await report(sample,send);
 now=5000;await report({...sample,at:now,currentTime:15},send);assert.equal(calls,1);
 now=7000;await report({...sample,at:now,currentTime:17},send);assert.equal(calls,2);
});

test('R50 telemetry deadlines recover after wall-clock rollback',async()=>{
 for(const mode of ['failure','standby','push']){
  let now=100000,calls=0;
  const window={OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_WS_ENABLED:true};
  const api=vm.runInNewContext(source+';OSRS_RADIO_TELEMETRY',{window,Date:{now:()=>now},setTimeout:()=>1,clearTimeout(){},AbortController});
  const track={video_id:'abcdefghijk',started_at:1};
  const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>200,getCurrentTime:()=>10,getPlayerState:()=>1};
  const report=async()=>{api.report({player,track,playingState:()=>1,reporterId:'test',send:async()=>{calls++;return {ok:mode!=='failure',clone:()=>({json:async()=>({reporter:false,retryAfterMs:22000})})};}});for(let i=0;i<30;i++)await Promise.resolve();};
  if(mode==='push')api.observeLease({videoId:track.video_id,startedAt:1,expiresAt:122000},track,100000);
  await report();assert.equal(calls,mode==='push'?0:1);
  now=1000;await report();assert.equal(calls,mode==='push'?1:2);
 }
});

test('R52 chat visibility reconciliation avoids recent and in-flight reads',()=>{
 const source=readFileSync(new URL('../public/js/chat.js',import.meta.url),'utf8');
 const start=source.indexOf('()=>{if(!document.hidden&&!chatLoading&&');
 const end=source.indexOf('});',start);
 assert.ok(start>=0&&end>start);
 for(const [hidden,loading,age,expected,available=false] of [[false,false,9999,0],[false,false,10000,1],[false,true,20000,0],[true,false,20000,0],[false,false,-1,1],[false,false,59999,0,true],[false,false,60000,1,true],[false,true,60000,0,true],[true,false,60000,0,true],[false,false,-1,1,true]]){
  let calls=0;
  const handler=vm.runInNewContext('('+source.slice(start,end+1)+')',{document:{hidden},chatLoading:loading,chatRealtimeAvailable:available,lastChatSnapshotAt:30000,Date:{now:()=>30000+age},polling:{invalidate(){calls++;}}});
  handler();assert.equal(calls,expected);
 }
});

test('R53 sustained playback telemetry over 5, 15, 30 and 60 simulated minutes',async()=>{
 for(const minutes of [5,15,30,60]){
  let now=100000;const buckets=Array(minutes).fill(0);
  const window={OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true};
  const api=vm.runInNewContext(source+';OSRS_RADIO_TELEMETRY',{window,Date:{now:()=>now},setTimeout:()=>1,clearTimeout(){},AbortController});
  for(let t=0;t<minutes*60;t++){
   now=100000+t*1000;
   const index=Math.floor(t/180),position=t%180;
   const track={video_id:'abcdefghijk',started_at:100000+index*180000};
   const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>180,getCurrentTime:()=>position,getPlayerState:()=>1};
   api.report({player,track,playingState:()=>1,reporterId:'test',enabled:true,send:async()=>{buckets[Math.floor(t/60)]++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};}});
   for(let i=0;i<30;i++)await Promise.resolve();
  }
  assert.ok(buckets.every(n=>n===4),JSON.stringify(buckets));
  console.log('R53 sustained telemetry',JSON.stringify({minutes,total:buckets.reduce((a,b)=>a+b,0),peak:Math.max(...buckets)}));
 }
});

test('R53 sustained reconciliation with a five-minute websocket outage',async()=>{
 let now=0,id=0;const timers=new Map(),calls=[];
 const window={setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout(key){timers.delete(key);}};
 vm.runInNewContext(pollingSource,{window});
 const poll=window.OSRS_REALTIME_POLLING.create({refresh:async()=>{calls.push(now);return true;},fallbackMs:5000,healthyMs:60000,retryOnError:true,reuseInFlightOnDisconnect:true});
 poll.setAvailable(true);poll.start();
 for(let t=0;t<3600000;t+=1000){
  now=t;if(t===900000)poll.setAvailable(false);if(t===1200000)poll.setAvailable(true);
  for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}
  for(let i=0;i<10;i++)await Promise.resolve();
 }
 poll.stop();
 const buckets=Array(60).fill(0);for(const t of calls)buckets[Math.floor(t/60000)]++;
 assert.ok(buckets.slice(0,15).every(n=>n===1),JSON.stringify(buckets));
 assert.ok(buckets.slice(15,20).every(n=>n===12),JSON.stringify(buckets));
 assert.ok(buckets.slice(21).every(n=>n===1),JSON.stringify(buckets));
 assert.ok(buckets[20]<=2,JSON.stringify(buckets));
 console.log('R53 reconciliation outage',JSON.stringify({total:calls.length,peak:Math.max(...buckets),buckets}));
});

test('R53 chat reconciliation over an hour with five-minute websocket outage',async()=>{
 let now=0,id=0;const timers=new Map(),calls=[];
 const window={setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout(key){timers.delete(key);}};
 vm.runInNewContext(pollingSource,{window});
 const poll=window.OSRS_REALTIME_POLLING.create({refresh:async()=>{calls.push(now);return true;},fallbackMs:10000,healthyMs:300000,retryOnError:true,reuseInFlightOnDisconnect:true});
 poll.setAvailable(true);poll.start();
 for(let t=0;t<3600000;t+=1000){
  now=t;if(t===900000)poll.setAvailable(false);if(t===1200000)poll.setAvailable(true);
  for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}
  for(let i=0;i<10;i++)await Promise.resolve();
 }
 poll.stop();
 const outage=calls.filter(t=>t>=900000&&t<1200000).length;
 assert.equal(outage,30);
 assert.ok(calls.filter(t=>t<900000).length<=3);
 assert.ok(calls.filter(t=>t>=1200000).length<=9);
 console.log('R53 chat outage',JSON.stringify({total:calls.length,outage}));
});

test('R55 shared negotiated heartbeat suppresses standby tabs but permits owner and expiry',async()=>{
 let now=100000,calls=0;const map=new Map();
 const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
 const share=vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}});
 const send=async()=>{calls++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};};
 const sample=(ownsTrack=false)=>({id:'abcdefghijk',startedAt:1,playing:true,duration:180,currentTime:(now-100000)/1000,at:now,leased:true,ownsTrack});
 await share(sample(true),send);
 for(let i=1;i<15;i++){now=100000+i*1000;assert.equal(await share(sample(),send),null);}
 assert.equal(calls,1);
 now=115000;await share(sample(),send);assert.equal(calls,2);
 now=116000;await share(sample(true),send);assert.equal(calls,3);
});

test('R55 shared cache retains legacy cadence and never suppresses a changed playback sample',async()=>{
 let now=100000,calls=0;const map=new Map();
 const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
 const share=vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}});
 const send=async()=>{calls++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:9000})})};};
 const sample=(overrides={})=>({id:'abcdefghijk',startedAt:1,playing:true,duration:180,currentTime:(now-100000)/1000,at:now,leased:true,ownsTrack:false,...overrides});
 await share(sample(),send);
 now+=2000;assert.equal(await share(sample(),send),null);
 now+=1000;await share(sample(),send);assert.equal(calls,2);
 now+=1000;await share(sample({playing:false}),send);assert.equal(calls,3);
 now+=1000;await share(sample({startedAt:2}),send);assert.equal(calls,4);
 now+=1000;await share(sample({startedAt:2,currentTime:90}),send);assert.equal(calls,5);
});

test('R55 paused shared samples retain short cadence even with negotiated lease',async()=>{
 let now=100000,calls=0;const map=new Map();
 const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
 const share=vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}});
 const send=async()=>{calls++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};};
 const sample=()=>({id:'abcdefghijk',startedAt:1,playing:false,duration:180,currentTime:10,at:now,leased:true,ownsTrack:false});
 await share(sample(),send);now+=3000;await share(sample(),send);assert.equal(calls,2);
});

test('R55 newly claiming shared tab retains short suppression until established owner heartbeat',async()=>{
 let now=100000,calls=0;const map=new Map();
 const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
 const share=vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}});
 const send=async()=>{calls++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};};
 const sample=()=>({id:'abcdefghijk',startedAt:1,playing:true,duration:180,currentTime:(now-100000)/1000,at:now,leased:true,ownsTrack:false});
 await share(sample(),send);now+=3000;await share(sample(),send);assert.equal(calls,2);
});

test('R56 shared cache reduces redundant same-browser attempts at six scales',async()=>{
 for(const size of [1,5,10,25,50,100]){
  let now=100000,calls=0;const map=new Map();
  const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
  const shares=Array.from({length:size},()=>vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}}));
  const send=async()=>{calls++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};};
  for(let second=0;second<60;second++){
   now=100000+second*1000;
   const sample={id:'abcdefghijk',startedAt:1,playing:true,duration:180,currentTime:second,at:now,leased:true};
   if(second%15===0)await shares[0]({...sample,ownsTrack:true},send);
   for(let i=1;i<size;i++)await shares[i]({...sample,ownsTrack:false},send);
  }
  assert.equal(calls,4);
  console.log('R56_SHARED_CACHE '+JSON.stringify({size,calls}));
 }
});

test('R56 shared cache recovers after owner stops and storage becomes unavailable',async()=>{
 let now=100000,calls=0,broken=false;const map=new Map();
 const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>{if(broken)throw Error('storage');return map.get(k)||null;},setItem:(k,v)=>{if(broken)throw Error('storage');map.set(k,v);}}};
 const share=vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}});
 const send=async()=>{calls++;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};};
 const sample=(ownsTrack=false)=>({id:'abcdefghijk',startedAt:1,playing:true,duration:180,currentTime:(now-100000)/1000,at:now,leased:true,ownsTrack});
 await share(sample(true),send);
 now+=14000;assert.equal(await share(sample(),send),null);
 now+=1000;await share(sample(),send);assert.equal(calls,2);
 broken=true;now+=1000;await share(sample(),send);assert.equal(calls,3);
});

test('R56 delayed owner confirmation cannot extend shared cache beyond original lease age',async()=>{
 let now=100000,calls=0;const map=new Map();
 const window={navigator:{locks:{request:async(k,o,fn)=>fn({})}},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)}};
 const share=vm.runInNewContext(source+';reportSharedRadioTelemetry',{window,Date:{now:()=>now}});
 const send=async()=>{calls++;if(calls===1)now+=8000;return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};};
 const sample=(ownsTrack=false)=>({id:'abcdefghijk',startedAt:1,playing:true,duration:180,currentTime:(now-100000)/1000,at:now,leased:true,ownsTrack});
 await share(sample(true),send);
 now=121000;assert.equal(await share(sample(),send),null);
 now=122000;await share(sample(),send);assert.equal(calls,2);
});

test('R61 scheduler bounds consecutive failures and resets on explicit recovery',async()=>{
 let now=0,id=0,ok=false;const timers=new Map(),calls=[];
 const window={setTimeout(fn,ms){timers.set(++id,{fn,at:now+ms});return id;},clearTimeout(key){timers.delete(key);}};
 vm.runInNewContext(pollingSource,{window});
 const poll=window.OSRS_REALTIME_POLLING.create({refresh:async()=>{calls.push(now);return ok;},fallbackMs:5000,healthyMs:60000,retryOnError:true,failureBackoffMaxMs:30000});
 const drain=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
 poll.start();await drain();
 for(now=1000;now<60000;now+=1000){for(const [key,t] of [...timers])if(t.at<=now){timers.delete(key);t.fn();}await drain();}
 assert.deepEqual(calls,[0,5000,15000,35000]);
 ok=true;poll.invalidate();await drain();
 assert.equal(calls.at(-1),60000);
 assert.equal([...timers.values()][0].at,65000);
 poll.stop();
});

test('R80 opt-in stable owner cadence preserves legacy and immediate pause',async()=>{
 for(const enabled of [false,true]){
  let now=100000,position=0,playing=1;const calls=[];
  const window={OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true,OSRS_R80_TELEMETRY_ENABLED:enabled};
  const api=vm.runInNewContext(source+';OSRS_RADIO_TELEMETRY',{window,Date:{now:()=>now},setTimeout:()=>1,clearTimeout(){},AbortController});
  const track={video_id:'abcdefghijk',started_at:100000};
  const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>600,getCurrentTime:()=>position,getPlayerState:()=>playing};
  for(let t=0;t<=60;t++){now=100000+t*1000;position=t;if(t===60)playing=2;
   api.report({player,track,playingState:()=>1,reporterId:'test',enabled:true,send:async()=>{calls.push(t);return {ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};}});
   for(let i=0;i<30;i++)await Promise.resolve();
  }
  assert.deepEqual(calls,enabled?[0,18,36,54,60]:[0,15,30,45,60]);
 }
});

test('R80 slow acknowledgement retains conservative cadence',async()=>{
 let now=100000,position=0;const calls=[];let resolveFirst;
 const window={OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_FIVE_SECONDS_ENABLED:true,OSRS_R80_TELEMETRY_ENABLED:true};
 const api=vm.runInNewContext(source+';OSRS_RADIO_TELEMETRY',{window,Date:{now:()=>now},setTimeout:()=>1,clearTimeout(){},AbortController});
 const track={video_id:'abcdefghijk',started_at:100000};
 const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>600,getCurrentTime:()=>position,getPlayerState:()=>1};
 const response={ok:true,clone:()=>({json:async()=>({reporter:true,leaseMs:22000})})};
 for(let t=0;t<=35;t++){now=100000+t*1000;position=t;if(t===2)resolveFirst(response);
  api.report({player,track,playingState:()=>1,reporterId:'test',enabled:true,send:()=>{calls.push(t);return t===0?new Promise(resolve=>{resolveFirst=resolve;}):Promise.resolve(response);}});
  for(let i=0;i<30;i++)await Promise.resolve();
 }
 assert.deepEqual(calls,[0,15,33]);
});

test('R80 independent browser model at six scales with lease push and owner departure',async()=>{
 for(const size of [1,5,10,25,50,100])for(const extended of [false,true]){
  let now=100000,owner=-1,expires=0,writes=0,attempts=0;
  const track={video_id:'abcdefghijk',started_at:100000};
  const clients=Array.from({length:size},()=>vm.runInNewContext(source+';OSRS_RADIO_TELEMETRY',{window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_WS_ENABLED:true,OSRS_R80_TELEMETRY_ENABLED:extended},Date:{now:()=>now},setTimeout:()=>1,clearTimeout(){},AbortController}));
  const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>600,getCurrentTime:()=>(now-100000)/1000,getPlayerState:()=>1};
  for(let t=0;t<300;t++){
   now=100000+t*1000;
   for(let i=0;i<size;i++){
    if(size>1&&i===0&&t>=150)continue;
    clients[i].report({player,track,playingState:()=>1,reporterId:'client-'+i,enabled:true,send:async()=>{
     attempts++;const granted=owner===i||now>=expires;
     if(granted){owner=i;expires=now+22000;writes++;for(const client of clients)client.observeLease({videoId:track.video_id,startedAt:track.started_at,expiresAt:expires},track,now);}
     return {ok:true,clone:()=>({json:async()=>granted?{reporter:true,leaseMs:22000}:{reporter:false,retryAfterMs:expires-now}})};
    }});
   }
   for(let i=0;i<30;i++)await Promise.resolve();
  }
  assert.ok(writes<=20&&writes>=16);assert.equal(attempts,writes);if(size>1)assert.notEqual(owner,0);
  console.log('R80_INDEPENDENT_MODEL',JSON.stringify({size,extended,writes,attempts,owner}));
 }
});

test('R80 mixed legacy and extended clients with delayed or missing lease pushes',async()=>{
 for(const delay of [0,2,5,Infinity])for(const extendedOwner of [false,true]){
  let now=100000,owner=-1,expires=0,writes=0,attempts=0;const pushes=[];
  const track={video_id:'abcdefghijk',started_at:100000};
  const clients=Array.from({length:5},(_,i)=>vm.runInNewContext(source+';OSRS_RADIO_TELEMETRY',{window:{OSRS_ADAPTIVE_TELEMETRY_ENABLED:true,OSRS_GLOBAL_TELEMETRY_ENABLED:true,OSRS_TELEMETRY_WS_ENABLED:true,OSRS_R80_TELEMETRY_ENABLED:i%2===0?extendedOwner:!extendedOwner},Date:{now:()=>now},setTimeout:()=>1,clearTimeout(){},AbortController}));
  const player={getVideoData:()=>({video_id:track.video_id}),getDuration:()=>600,getCurrentTime:()=>(now-100000)/1000,getPlayerState:()=>1};
  for(let t=0;t<300;t++){
   now=100000+t*1000;
   for(const push of pushes.splice(0).filter(p=>{if(p.at>now){pushes.push(p);return false;}return true;}))for(const client of clients)client.observeLease(push.message,track,now);
   for(let i=0;i<clients.length;i++){
    if(i===0&&t>=150)continue;
    clients[i].report({player,track,playingState:()=>1,reporterId:'mixed-'+i,enabled:true,send:async()=>{
     attempts++;const granted=owner===i||now>=expires;
     if(granted){owner=i;expires=now+22000;writes++;if(Number.isFinite(delay))pushes.push({at:now+delay*1000,message:{videoId:track.video_id,startedAt:track.started_at,expiresAt:expires}});}
     return {ok:true,clone:()=>({json:async()=>granted?{reporter:true,leaseMs:22000}:{reporter:false,retryAfterMs:expires-now}})};
    }});
   }
   for(let i=0;i<30;i++)await Promise.resolve();
  }
  assert.notEqual(owner,0);assert.ok(writes>=15&&writes<=21);assert.ok(attempts<=100);
  console.log('R80_MIXED_MODEL',JSON.stringify({delay:String(delay),extendedOwner,writes,attempts,owner}));
 }
});
