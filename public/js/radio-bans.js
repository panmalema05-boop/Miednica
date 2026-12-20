/* Mennica Radio — panel aktywnych blokad i historia moderacji.
   DOM root: #radioBansApp. Backend: GET /api/radio/bans,
   POST /api/radio/admin (action=unban-track). Worker jest źródłem uprawnień. */
(function(){
  const $=id=>document.getElementById(id);
  const notice=$('radioBansNotice'),app=$('radioBansApp'),list=$('radioBansList');
  let bannedTracks=[],historyEntries=[];
  const dateLabel=value=>{
    const date=new Date(Number(value)||0);
    return Number.isNaN(date.getTime())?'Nieznana data':new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short'}).format(date);
  };
  function showNotice(message,isError=false){
    notice.textContent=message;
    notice.classList.toggle('is-error',!!isError);
    notice.hidden=false;
  }
  async function readJson(response){
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||'Nie udało się wykonać operacji.');
    return data;
  }
  function renderBanned(){
    const query=String($('radioBansSearch').value||'').trim().toLocaleLowerCase('pl-PL');
    const filtered=bannedTracks.filter(track=>
      [track.title,track.videoId,track.bannedByRole].some(value=>String(value||'').toLocaleLowerCase('pl-PL').includes(query))
    );
    $('radioBansCount').textContent='Aktywne blokady: '+bannedTracks.length+(query?' • znaleziono: '+filtered.length:'');
    list.replaceChildren();
    if(!filtered.length){
      const empty=document.createElement('div');
      empty.className='radio-bans-empty';
      empty.textContent=query?'Nie znaleziono pasujących utworów.':'Lista zbanowanych utworów jest pusta.';
      list.append(empty);
      return;
    }
    filtered.forEach(track=>{
      const item=document.createElement('article');item.className='radio-bans-item';
      const image=document.createElement('img');image.className='radio-bans-thumb';image.alt='Miniatura filmu YouTube';
      if(typeof track.thumbnailUrl==='string'&&track.thumbnailUrl.startsWith('https://'))image.src=track.thumbnailUrl;
      else image.hidden=true;
      const details=document.createElement('div');
      const title=document.createElement('h3');title.className='radio-bans-item-title';title.textContent=track.title||track.videoId;
      const meta=document.createElement('div');meta.className='radio-bans-meta';
      meta.textContent='Zbanował: '+(track.bannedByRole||'Nieznana rola')+' • '+dateLabel(track.bannedAt);
      const video=document.createElement('a');video.className='radio-bans-video';video.href='https://www.youtube.com/watch?v='+encodeURIComponent(track.videoId);video.target='_blank';video.rel='noopener noreferrer';video.textContent='Otwórz film na YouTube';
      details.append(title,meta,video);
      const button=document.createElement('button');button.type='button';button.className='radio-bans-unban';button.textContent='Odbanuj';
      button.addEventListener('click',()=>unbanTrack(track.videoId,track.title,button));
      item.append(image,details,button);list.append(item);
    });
  }
  function renderHistory(){
    const root=$('radioBansHistory');root.replaceChildren();
    if(!historyEntries.length){
      const empty=document.createElement('li');empty.textContent='Brak zapisanej historii moderacji.';root.append(empty);return;
    }
    historyEntries.forEach(entry=>{
      const item=document.createElement('li');item.className=entry.action==='ban'?'is-ban':'is-unban';
      const description=document.createElement('span');
      const action=document.createElement('strong');action.textContent=entry.action==='ban'?'Zbanowano: ':'Odbanowano: ';
      description.append(action,document.createTextNode(entry.title||entry.videoId));
      const meta=document.createElement('time');meta.dateTime=new Date(Number(entry.createdAt)||0).toISOString();
      meta.textContent=(entry.actorRole||'Nieznana rola')+' • '+dateLabel(entry.createdAt);
      item.append(description,meta);root.append(item);
    });
  }
  async function load(){
    showNotice('Sprawdzanie uprawnień…');
    try{
      const statusResponse=await fetch('/api/admin/status',{cache:'no-store',credentials:'same-origin'});
      const status=await readJson(statusResponse);
      if(!status.isDJ){
        app.hidden=true;
        showNotice('Ta strona jest dostępna wyłącznie dla zalogowanych administratorów i DJ-ów. Zaloguj się na stronie radia lub w czacie, a następnie wróć tutaj.',true);
        return;
      }
      const response=await fetch('/api/radio/bans',{cache:'no-store',credentials:'same-origin'});
      const data=await readJson(response);
      bannedTracks=Array.isArray(data.banned)?data.banned:[];
      historyEntries=Array.isArray(data.history)?data.history:[];
      app.hidden=false;notice.hidden=true;
      renderBanned();renderHistory();
    }catch(error){
      app.hidden=true;
      showNotice(error.message||'Nie udało się pobrać danych moderacji.',true);
    }
  }
  async function unbanTrack(videoId,title,button){
    if(!confirm('Odbanować "'+String(title||videoId)+'"? Po odbanowaniu utwór znów będzie można dodawać do radia.'))return;
    button.disabled=true;
    try{
      const response=await fetch('/api/radio/admin',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'unban-track',videoId})});
      await readJson(response);
      await load();
    }catch(error){
      button.disabled=false;
      showNotice(error.message||'Nie udało się odbanować utworu.',true);
    }
  }
  $('radioBansSearch').addEventListener('input',renderBanned);
  load();
})();
