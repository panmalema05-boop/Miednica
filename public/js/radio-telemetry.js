/* RuneLite playback telemetry. No timer ownership. */
let radioTelemetryConfirmed=null;
let radioTelemetryPending=false;
let radioTelemetryFailure=null;
let radioTelemetryStale=null;
let radioTelemetryLease=null;
let radioTelemetryOwner=false;
let radioTelemetryOwnerTrack=null;
let radioTelemetryPush=null;
// Bound adaptive requests so a stalled fetch cannot hold a cross-tab lock indefinitely.
function boundedRadioTelemetry(send){
 const controller=new AbortController();
 let timer;
 return Promise.race([
  Promise.resolve(send(controller.signal)),
  new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Telemetry timeout'));},8000);})
 ]).finally(()=>clearTimeout(timer));
}
// Share only confirmed, matching playback samples; never cache failed requests.
async function reportSharedRadioTelemetry(sample,send){
 const key='mennicaRadioTelemetry:v1';
 const locks=window.navigator?.locks;
 if(!locks||typeof locks.request!=='function')return send();
 let entered=false;
 try{return await locks.request(key,{ifAvailable:true},async lock=>{
  entered=true;
  if(!lock)return null;
  let previous;
  try{previous=JSON.parse(window.localStorage.getItem(key)||'null');}catch(_){}
  const now=sample.at;
  if(!sample.ownsTrack&&previous&&previous.id===sample.id&&previous.startedAt===sample.startedAt&&previous.playing===sample.playing&&previous.duration===sample.duration&&now>=previous.at&&now-(previous.confirmedAt??previous.at)>=0&&now-(previous.confirmedAt??previous.at)<(sample.playing&&sample.leased&&previous.leaseMs>=22000&&previous.ownsTrack===true?Math.max(0,Math.min(window.OSRS_R80_TELEMETRY_ENABLED===true&&previous.confirmedAt-previous.at<=1000?18000:15000,22000-((previous.confirmedAt??previous.at)-previous.at))):3000)&&Math.abs(sample.currentTime-previous.currentTime-(sample.playing?(now-previous.at)/1000:0))<1.5)return null;
  const response=await send();
  if(response?.ok){try{const result=sample.leased?await response.clone().json():null;if(!sample.leased||result?.reporter===true)window.localStorage.setItem(key,JSON.stringify({...sample,leaseMs:Number(result?.leaseMs)||0,confirmedAt:Date.now()}));}catch(_){}}
  return response;
 });}catch(error){if(entered)throw error;return send();}
}
const OSRS_RADIO_TELEMETRY = Object.freeze({
 observeLease(message,track,serverNow){
  if(window.OSRS_TELEMETRY_WS_ENABLED!==true||window.OSRS_GLOBAL_TELEMETRY_ENABLED!==true||!track||message?.videoId!==track.video_id||message.startedAt!==Number(track.started_at)||!Number.isFinite(serverNow))return;
  const remaining=message.expiresAt-serverNow;
  if(!Number.isFinite(remaining)||remaining<=0||remaining>23000)return;
  if(radioTelemetryPush?.id===message.videoId&&radioTelemetryPush.startedAt===message.startedAt&&radioTelemetryPush.expiresAt>=message.expiresAt)return;
  radioTelemetryPush={id:message.videoId,startedAt:message.startedAt,expiresAt:message.expiresAt,until:Date.now()+Math.min(22000,remaining)};
 },
 clearLease(){radioTelemetryPush=null;},
 report({player,track,playingState,send,reporterId,enabled=true}){
if(!player||!track?.video_id)return;try{const id=player.getVideoData&&player.getVideoData().video_id;if(id!==track.video_id)return;const duration=player.getDuration(),currentTime=player.getCurrentTime(),playing=player.getPlayerState()===playingState();if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(currentTime)||currentTime<0)return;const adaptive=window.OSRS_ADAPTIVE_TELEMETRY_ENABLED===true,now=Date.now(),startedAt=Number(track.started_at);
const lease=adaptive&&window.OSRS_GLOBAL_TELEMETRY_ENABLED===true&&typeof reporterId==='string';
if(lease&&!enabled&&!(radioTelemetryOwner&&radioTelemetryOwnerTrack?.id===id&&radioTelemetryOwnerTrack.startedAt===startedAt))return;
if(lease&&!enabled&&playing)return;
const matchingPush=lease&&window.OSRS_TELEMETRY_WS_ENABLED===true&&radioTelemetryPush?.id===id&&radioTelemetryPush.startedAt===startedAt;
const ownsTrack=radioTelemetryOwner&&radioTelemetryOwnerTrack?.id===id&&radioTelemetryOwnerTrack.startedAt===startedAt;
if(matchingPush&&now<radioTelemetryPush.until&&radioTelemetryPush.until-now<=22000&&!ownsTrack)return;
// Once a known lease expires, permit one immediate HTTP attempt; subsequent
// denials retain the old retry interval if the push path is unavailable.
if(matchingPush&&(now>=radioTelemetryPush.until||radioTelemetryPush.until-now>22000)){radioTelemetryPush=null;if(!ownsTrack)radioTelemetryLease=null;}
if(lease&&radioTelemetryLease&&radioTelemetryLease.id===id&&radioTelemetryLease.startedAt===startedAt&&now<radioTelemetryLease.until&&radioTelemetryLease.until-now<=22000)return;
if(window.OSRS_R105_STALE_TELEMETRY_ENABLED===true&&radioTelemetryStale?.id===id&&radioTelemetryStale.startedAt===startedAt&&now<radioTelemetryStale.until)return;
const previous=radioTelemetryConfirmed;
if(adaptive&&radioTelemetryPending)return;
if(lease&&!enabled&&!playing&&previous?.id===id&&previous.startedAt===startedAt&&previous.playing===false)return;
if(adaptive&&radioTelemetryFailure?.id===id&&radioTelemetryFailure.startedAt===startedAt&&radioTelemetryFailure.playing===playing&&now<radioTelemetryFailure.until&&radioTelemetryFailure.until-now<=40000)return;
const deferFailure=()=>{const old=radioTelemetryFailure;const count=old?.id===id&&old.startedAt===startedAt&&old.playing===playing?Math.min(4,old.count+1):1;radioTelemetryFailure={id,startedAt,playing,count,until:Date.now()+5000*2**(count-1)};};
const stableInterval=playing&&lease&&ownsTrack&&radioTelemetryOwnerTrack.leaseMs>=22000?(window.OSRS_R80_TELEMETRY_ENABLED===true&&radioTelemetryOwnerTrack.rttMs<=1000?18000:15000):(window.OSRS_TELEMETRY_FIVE_SECONDS_ENABLED===true?5000:3000);
if(adaptive&&previous&&previous.id===id&&previous.startedAt===startedAt&&previous.playing===playing&&previous.duration===duration&&now>=previous.at&&now-previous.at<stableInterval&&Math.abs(currentTime-previous.currentTime-(playing?(now-previous.at)/1000:0))<1.5)return;
if(adaptive)radioTelemetryPending=true;
let request;
try{const transmit=(signal)=>send('/api/radio/plugin/track-progress',{method:'POST',headers:{'Content-Type':'application/json',...(lease?{'X-Radio-Telemetry-Reporter':reporterId}:{})},body:JSON.stringify({videoId:id,startedAt:Number(track.started_at),duration,currentTime,playing}),cache:'no-store',keepalive:true,...(signal?{signal}:{})});const bounded=()=>boundedRadioTelemetry(transmit);request=adaptive&&window.OSRS_SHARED_TELEMETRY_ENABLED===true?reportSharedRadioTelemetry({id,startedAt,playing,duration,currentTime,at:now,leased:lease,ownsTrack},bounded):adaptive?bounded():transmit();}catch(error){if(adaptive){radioTelemetryPending=false;deferFailure();}throw error;}
if(adaptive){Promise.resolve(request).then(async response=>{if(!response)return;
 if(!response.ok){
  if(window.OSRS_R105_STALE_TELEMETRY_ENABLED===true&&response.status===409){
   let result;try{result=await response.clone().json();}catch(_){}
   if(result?.stale===true&&result.code==='STALE_TRACK'){deferFailure();radioTelemetryStale={id,startedAt,until:Math.max(Date.now()+15000,radioTelemetryFailure.until)};return;}
  }
  deferFailure();return;
 }
 radioTelemetryFailure=null;
 if(lease){
  let result;try{result=await response.clone().json();}catch(_){}
  if(result?.reporter===false){radioTelemetryOwner=false;radioTelemetryOwnerTrack=null;radioTelemetryLease={id,startedAt,until:Date.now()+Math.max(1000,Math.min(22000,Number(result.retryAfterMs)||0))};return;}
  if(result?.reporter===true){radioTelemetryOwner=enabled&&playing;radioTelemetryOwnerTrack=radioTelemetryOwner?{id,startedAt,leaseMs:Number(result.leaseMs)||0,rttMs:Math.max(0,Date.now()-now)}:null;radioTelemetryLease=null;}
 }
 radioTelemetryConfirmed={id,startedAt,playing,duration,currentTime,at:now};
}).catch(deferFailure).finally(()=>{radioTelemetryPending=false;});}else{request.catch(()=>{});}}catch(_){}
 }
});
