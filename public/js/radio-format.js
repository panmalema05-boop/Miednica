/* Pure radio display helpers. No DOM, network, timers or shared state. */
const OSRS_RADIO_FORMAT = Object.freeze({
formatTime: v=>{v=Math.max(0,Math.floor(Number(v)||0));return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');}
});
