/* RuneLite playback telemetry. No timer ownership. */
const OSRS_RADIO_TELEMETRY = Object.freeze({
 report({player,track,playingState,send}){
if(!player||!track?.video_id)return;try{const id=player.getVideoData&&player.getVideoData().video_id;if(id!==track.video_id)return;const duration=player.getDuration(),currentTime=player.getCurrentTime(),playing=player.getPlayerState()===playingState();if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(currentTime)||currentTime<0)return;send('/api/radio/plugin/track-progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({videoId:id,startedAt:Number(track.started_at),duration,currentTime,playing}),cache:'no-store',keepalive:true}).catch(()=>{});}catch(_){}
 }
});
