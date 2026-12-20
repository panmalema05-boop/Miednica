/* Queue rendering only. State and action callbacks are supplied by the coordinator. */
const OSRS_RADIO_QUEUE = Object.freeze({
 render(list,{state,userEnabled,clueSkipBalance,isAdmin,voteQueueSong,useClueSkip,removeSong,banTrack,reorderSongs}){
  if(list.dataset.reordering==="true")return;
  list.replaceChildren();
  state.queue.forEach((q,i)=>{
   const row=document.createElement('div');row.className='mennica-radio-queue-row';row.dataset.queueId=String(q.id);
   const number=document.createElement('span');number.className='mennica-radio-queue-number';number.textContent=String(i+1).padStart(2,'0');
   const details=document.createElement('div');details.className='mennica-radio-queue-details';
   const title=document.createElement('strong');title.textContent=q.title;
   const by=document.createElement('small');by.append('Dodano przez: ',window.OSRS_CLAN_RANKS.create(q.requestedBy||'Nieznany'));details.append(title,by);row.append(number,details);
   const actions=document.createElement('div');actions.className='mennica-radio-queue-actions';
   const vote=document.createElement('button');vote.type='button';vote.className='mennica-radio-queue-skip'+(q.skipVotedByMe?' is-voted':'');vote.disabled=!userEnabled||Number(state.listenerCount)<1||!!q.skipVotedByMe;vote.hidden=false;vote.setAttribute('aria-pressed',String(!!q.skipVotedByMe));vote.title=q.skipVotedByMe?'Twój głos został oddany':'Głosuj za usunięciem tego utworu z kolejki';vote.innerHTML='<span>SKIP</span><small>'+(Number(q.skipVoteCount)||0)+'/'+(Number(state.listenerCount)||0)+'</small>';vote.addEventListener('click',()=>voteQueueSong(q.id));actions.append(vote);
   const earned=document.createElement('button');earned.type='button';earned.className='mennica-radio-queue-earned';earned.textContent='SKIP';earned.hidden=clueSkipBalance<1;earned.disabled=!userEnabled||earned.hidden;earned.title='Zużyj zdobyty skip, aby usunąć ten utwór z kolejki';earned.addEventListener('click',()=>useClueSkip('remove',q.id));actions.append(earned);
   if(isAdmin){
    const grip=document.createElement('button');grip.type='button';grip.className='mennica-radio-queue-grip';grip.textContent='⠿';grip.title='Przeciągnij, aby zmienić kolejność';grip.setAttribute('aria-label','Przenieś '+q.title+' (strzałki góra/dół)');
    const ids=()=>Array.from(list.children,r=>Number(r.dataset.queueId));
    grip.addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const before=ids(),order=[...before],i=order.indexOf(Number(q.id)),j=i+(e.key==='ArrowUp'?-1:1);if(j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];reorderSongs(before,order);});
    grip.addEventListener('pointerdown',e=>{
     if(e.button!==0||list.dataset.reordering==='true')return;e.preventDefault();
     const before=ids();list.dataset.reordering='true';row.classList.add('is-dragging');grip.setPointerCapture(e.pointerId);
     const move=ev=>{if(ev.pointerId!==e.pointerId)return;const rect=list.getBoundingClientRect();if(ev.clientY<rect.top+24)list.scrollTop-=12;else if(ev.clientY>rect.bottom-24)list.scrollTop+=12;const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.mennica-radio-queue-row');if(target&&target!==row&&target.parentElement===list){const b=target.getBoundingClientRect();list.insertBefore(row,ev.clientY<b.top+b.height/2?target:target.nextSibling);}};
     const finish=ev=>{if(ev.pointerId!==e.pointerId)return;grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',finish);grip.removeEventListener('pointercancel',finish);grip.removeEventListener('lostpointercapture',finish);row.classList.remove('is-dragging');delete list.dataset.reordering;const order=ids();if(ev.type==='pointerup'&&before.join()!==order.join())reorderSongs(before,order);else reorderSongs(before,before);};
     grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',finish);grip.addEventListener('pointercancel',finish);grip.addEventListener('lostpointercapture',finish);
    });number.replaceChildren(grip);
    const arrows=document.createElement('div');arrows.className='mennica-radio-queue-arrows';
    for(const delta of [-1,1]){
     const button=document.createElement('button');button.type='button';button.textContent=delta<0?'▲':'▼';button.title=delta<0?'Przesuń utwór w górę':'Przesuń utwór w dół';button.setAttribute('aria-label',button.title+': '+q.title);button.disabled=delta<0?i===0:i===state.queue.length-1;
     button.addEventListener('click',()=>{if(list.dataset.reordering==='true')return;const before=ids(),order=[...before],from=order.indexOf(Number(q.id)),to=from+delta;if(from<0||to<0||to>=order.length)return;[order[from],order[to]]=[order[to],order[from]];reorderSongs(before,order);});
     arrows.append(button);
    }
    actions.prepend(arrows);

    const remove=document.createElement('button');remove.type='button';remove.className='mennica-radio-queue-admin-remove';remove.textContent='Usuń';remove.title='Usuń utwór z kolejki';remove.addEventListener('click',()=>removeSong(q.id));actions.append(remove);
    const ban=document.createElement('button');ban.type='button';ban.className='mennica-radio-queue-admin-ban';ban.textContent='Ban';ban.title='Zablokuj ten film i usuń go z kolejki';ban.addEventListener('click',()=>banTrack(q.videoId,q.title));actions.append(ban);
   }
   row.append(actions);
   list.append(row);
  });
 }
});
