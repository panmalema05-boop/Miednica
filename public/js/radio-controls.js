/* Current-track skip controls; no network or playback ownership. */
const OSRS_RADIO_CONTROLS = Object.freeze({
 renderSkip({$,state,userEnabled,t,clueSkipBalance}){
  const skipBtn=$('radioSkipBtn'),djSkipBtn=$('radioDjSkipBtn'),skipVotes=Number(state.skipVoteCount)||0,skipTotal=Number(state.listenerCount)||0,hasVoted=!!state.skipVotedByMe,hasClueSkip=clueSkipBalance>0;
  skipBtn.hidden=false;skipBtn.disabled=!userEnabled||!t||skipTotal<1||hasVoted;
  if(djSkipBtn){djSkipBtn.hidden=true;djSkipBtn.disabled=true;}
  skipBtn.classList.toggle('is-voted',hasVoted);
  skipBtn.setAttribute('aria-pressed',String(hasVoted));
  skipBtn.title=hasVoted?'Twój głos został oddany':'Głosuj za pominięciem bieżącego utworu';
  $('radioSkipVotes').textContent=skipVotes+'/'+skipTotal;
  const earnedBtn=$('radioEarnedSkipBtn');if(earnedBtn){earnedBtn.hidden=!hasClueSkip;earnedBtn.disabled=!userEnabled||!t||!hasClueSkip;}
 }
});
