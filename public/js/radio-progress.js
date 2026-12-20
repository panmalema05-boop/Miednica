/* Progress display, independent of polling and playback lifecycle. */
const OSRS_RADIO_PROGRESS = Object.freeze({
 paint({player,track,$,fmt}){
  if(!player||!track?.video_id)return;
  try{
   const dur=player.getDuration(),cur=player.getCurrentTime();
   const time=$('radioTime'),progress=$('radioProgress');
   const label=fmt(cur)+' / '+fmt(dur);
   const width=(dur?Math.min(100,cur/dur*100):0)+'%';
   if(time.textContent!==label)time.textContent=label;
   if(progress.style.width!==width)progress.style.width=width;
  }catch(e){}
 }
});
