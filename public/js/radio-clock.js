/* Pure playback position calculation. No player or network dependencies. */
const OSRS_RADIO_CLOCK = Object.freeze({
 expectedPosition(t,clockOffset,now){if(!t?.video_id)return 0;if(t.paused&&t.paused_at)return Math.max(0,(Number(t.paused_at)-Number(t.started_at))/1000);return Math.max(0,(now+clockOffset-Number(t.started_at))/1000);}
});
