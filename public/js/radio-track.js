/* Current-track metadata and administrator controls. */
const OSRS_RADIO_TRACK = Object.freeze({
 render({$,t,isAdmin,removeCurrentSong,banTrack}){
  const title=$('radioCurrentTitle');
  const label=t?.title||'Brak odtwarzanego utworu';
  if(title.textContent!==label)title.textContent=label;
  const currentBy=$('radioCurrentBy');
  const byLabel=t?'Dodał: '+(t.requested_by||'Gość')+' • YouTube':'Dodaj pierwszy utwór do radia';
  // Non-admin display has no action handlers to refresh.
  if(!isAdmin&&currentBy.dataset.byLabel===byLabel&&currentBy.dataset.adminDisplay==='false')return;
  currentBy.dataset.byLabel=byLabel;currentBy.dataset.adminDisplay=String(!!isAdmin);
  if(t)currentBy.replaceChildren('Dodał: ',window.OSRS_CLAN_RANKS.create(t.requested_by||'Gość'),' • YouTube');
  else currentBy.replaceChildren(document.createTextNode(byLabel));
  if(isAdmin&&t){
   const removeCurrent=document.createElement('button');
   removeCurrent.type='button';
   removeCurrent.className='mennica-radio-queue-admin-remove mennica-radio-current-admin-remove';
   removeCurrent.textContent='Usuń';
   removeCurrent.title='Usuń aktualny utwór i odtwórz następny';
   removeCurrent.addEventListener('click',removeCurrentSong);
   currentBy.append(removeCurrent);
   const banCurrent=document.createElement('button');
   banCurrent.type='button';
   banCurrent.className='mennica-radio-queue-admin-ban mennica-radio-current-admin-ban';
   banCurrent.textContent='Ban';
   banCurrent.title='Zablokuj ten film i usuń go z odtwarzania';
   banCurrent.addEventListener('click',()=>banTrack(t.video_id,t.title));
   currentBy.append(banCurrent);
  }
 }
});
