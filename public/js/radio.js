/* MENNICA RADIO — cały stan i obsługa odtwarzacza, kolejki, SKIP, sesji
 * słuchacza/DJ, resize i synchronizacji należą do tego modułu.
 * DOM root: #mennicaRadioDock. Style: /css/radio.css.
 * Backend: /api/radio/*; uprawnienia zawsze weryfikuje Worker.
 * Komunikacja z innymi widżetami wyłącznie przez opisane zdarzenia/API window.
 */
(function(){
 const dock=document.getElementById('mennicaRadioDock');if(!dock)return;
 const $=id=>dock.querySelector('#'+id),toggle=$('mennicaRadioToggle'),form=$('mennicaRadioAddForm');if(!form)return;
 // One radio instance per dock: avoid duplicate polling, pairing channels and listeners.
 if(dock.dataset.radioInitialized==='true')return;
 dock.dataset.radioInitialized='true';
 let player=null,userEnabled=false,isAdmin=false,isSiteAdmin=false,currentVideo='',currentStarted=0,pendingSeek=null,lastDriftCorrectionAt=0,refreshInFlight=false,clockOffset=0,bestRtt=Infinity,bestRttAt=0,state={state:null,queue:[]};
 // Opt-in local diagnostics: count radio-module fetch attempts, never payloads or query strings.
 const radioDiagnosticEnabled=new URLSearchParams(location.search).get('radioDiagnostics')==='1';
 const nativeRadioFetch=window.fetch.bind(window);
 // Resource Timing also observes requests from shared modules without patching global fetch.
 const radioResourceCounts=new Map(),radioResourceBuckets=new Map();
 if(radioDiagnosticEnabled&&typeof PerformanceObserver==='function')try{
  const observer=new PerformanceObserver(list=>{if(!userEnabled)return;for(const entry of list.getEntries())try{
   const url=new URL(entry.name);if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))continue;
   const key=/^\/api\/(?:radio(?:\/(?:listeners|advance|admin|skip|queue-skip|reorder|plugin\/(?:track-progress|pair\/confirm)))?|admin\/(?:status|dj-password)|clue\/(?:balance|draw|use)|boss-week|chat|clan\/achievements|discord\/calendar|discord\/events|dj\/login|dj\/logout|ge-prices|v1\/osrs\/latest)$/.test(url.pathname)?url.pathname:'other-api';
   radioResourceCounts.set(key,(radioResourceCounts.get(key)||0)+1);const bucket=Math.floor(Math.max(0,(Number.isFinite(entry.responseEnd)&&entry.responseEnd>0?entry.responseEnd:performance.now())-radioResourceWindowStart)/5000);radioResourceBuckets.set(bucket,(radioResourceBuckets.get(bucket)||0)+1);
  }catch(_){}});observer.observe({entryTypes:['resource']});
 }catch(_){}

 const radioDiagnosticCounts=new Map(),radioDiagnosticBuckets=new Map();
 let radioDiagnosticActiveMs=0,radioDiagnosticPlayingMs=0,radioDiagnosticWasPlaying=false,radioDiagnosticWasEnabled=false,radioDiagnosticLastTick=performance.now();
 function radioDiagnosticTick(){const now=performance.now(),elapsed=Math.max(0,now-radioDiagnosticLastTick);if(radioDiagnosticWasEnabled)radioDiagnosticActiveMs+=elapsed;radioDiagnosticWasEnabled=userEnabled;if(radioDiagnosticWasPlaying)radioDiagnosticPlayingMs+=elapsed;radioDiagnosticLastTick=now;try{radioDiagnosticWasPlaying=!!(userEnabled&&player&&player.getPlayerState()===window.YT?.PlayerState?.PLAYING);}catch(_){radioDiagnosticWasPlaying=false;}}
 let radioDiagnosticStart=Date.now(),radioResourceWindowStart=performance.now();
 function radioFetch(input,options){
  if(radioDiagnosticEnabled&&userEnabled){
   try{
    const url=new URL(typeof input==='string'?input:input.url,location.origin);
    if(url.origin===location.origin&&url.pathname.startsWith('/api/')){
     const path=/^\/api\/(?:radio(?:\/(?:listeners|advance|admin|skip|queue-skip|reorder|plugin\/track-progress))?|admin\/status|clue\/(?:balance|draw|use))$/.test(url.pathname)?url.pathname:'other-api';
     const key=(options?.method||'GET').toUpperCase()+' '+path;
     radioDiagnosticCounts.set(key,(radioDiagnosticCounts.get(key)||0)+1);const bucket=Math.floor(Math.max(0,Date.now()-radioDiagnosticStart)/5000);radioDiagnosticBuckets.set(bucket,(radioDiagnosticBuckets.get(bucket)||0)+1);
    }
   }catch(_){}
  }
  return nativeRadioFetch(input,options);
 }
 if(radioDiagnosticEnabled)setInterval(()=>{
  const now=Date.now();radioDiagnosticTick();
  if(radioDiagnosticActiveMs>0||radioDiagnosticCounts.size)console.info('[Mennica radio HTTP]',{seconds:Math.round((now-radioDiagnosticStart)/1000),activeSeconds:Math.round(radioDiagnosticActiveMs/1000),playingSeconds:Math.round(radioDiagnosticPlayingMs/1000),total:[...radioDiagnosticCounts.values()].reduce((a,b)=>a+b,0),peak5Seconds:Math.max(0,...radioDiagnosticBuckets.values()),fiveSecondBuckets:Object.fromEntries(radioDiagnosticBuckets),endpoints:Object.fromEntries(radioDiagnosticCounts)});
  if(radioDiagnosticActiveMs>0||radioResourceCounts.size)console.info('[Mennica page API resources]',{seconds:Math.round((now-radioDiagnosticStart)/1000),activeSeconds:Math.round(radioDiagnosticActiveMs/1000),playingSeconds:Math.round(radioDiagnosticPlayingMs/1000),total:[...radioResourceCounts.values()].reduce((a,b)=>a+b,0),peak5Seconds:Math.max(0,...radioResourceBuckets.values()),fiveSecondBuckets:Object.fromEntries(radioResourceBuckets),endpoints:Object.fromEntries(radioResourceCounts)});
  radioResourceCounts.clear();radioResourceBuckets.clear();radioResourceWindowStart=performance.now();radioDiagnosticCounts.clear();radioDiagnosticBuckets.clear();radioDiagnosticStart=now;radioDiagnosticActiveMs=0;radioDiagnosticPlayingMs=0;
 },60000);
 const powerButton=$('radioPowerBtn'),powerIndicator=$('radioPowerIndicator');
 const listenerCount=$('radioListenerCount'),onlineStatus=$('mennicaRadioOnlineStatus');
 const makeRadioId=()=>crypto.randomUUID?crypto.randomUUID():('mr-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 let listenerClientId='';
 try{listenerClientId=localStorage.getItem('mennicaRadioListenerId')||'';if(!listenerClientId){listenerClientId=makeRadioId();localStorage.setItem('mennicaRadioListenerId',listenerClientId);}}catch(_){listenerClientId=makeRadioId();}
 const listenerTabId=makeRadioId();
 let radioRealtime=null;
 const listenerTabsKey='mennicaRadioActiveTabs';
 function updateBrowserTabPresence(enabled){return OSRS_RADIO_PRESENCE.updateBrowserTabPresence(enabled,localStorage,listenerTabsKey,listenerTabId,Date.now);}
 const pairing=OSRS_RADIO_PAIRING.create({isEnabled:()=>userEnabled,listenerClientId,readApi:r=>readApi(r),feedback:(...args)=>feedback(...args)});
 const confirmPendingPair=()=>pairing.confirmPendingPair();
 let lockedRadioNick='';
 function applyPairedNick(nick){
  const input=$('mennicaRadioNick');if(!input)return;
  lockedRadioNick=typeof nick==='string'?nick:'';
  input.readOnly=!!lockedRadioNick;
  if(lockedRadioNick){input.value=lockedRadioNick;input.title='Nick pobrany z RuneLite';input.setAttribute('aria-readonly','true');}
  else {input.removeAttribute('title');input.removeAttribute('aria-readonly');}
 }
 window.addEventListener('mennica-radio-paired',()=>refresh(false,'pairing'));

 const resizeHandle=$('radioResizeHandle');

 const artWrap=$('radioArtWrap'),artResizeHandle=$('radioArtResizeHandle'),artPositionReset=$('radioArtPositionReset');
 let savedArtSize={width:150,height:84},artFloating=false,artTopLayer=false;
 const artMinWidth=120,artMinHeight=68;
 function setArtBox(left,top,width,height){
  const maxLeft=Math.max(0,window.innerWidth-artMinWidth),maxTop=Math.max(0,window.innerHeight-artMinHeight);
  left=Math.max(0,Math.min(maxLeft,left));top=Math.max(0,Math.min(maxTop,top));
  width=Math.max(artMinWidth,Math.min(window.innerWidth-left,width));
  height=Math.max(artMinHeight,Math.min(window.innerHeight-top,height));
  artWrap.style.setProperty('left',left+'px','important');
  artWrap.style.setProperty('top',top+'px','important');
  artWrap.style.setProperty('width',width+'px','important');
  artWrap.style.setProperty('height',height+'px','important');
  savedArtSize={width,height};
 }
 /* Iframe YouTube nigdy nie zmienia rodzica DOM. Pływające okno jest
    pozycjonowane względem viewportu, a nie siatki/menu radia. */
 function floatArt(rect){
  if(!artWrap||artFloating)return;
  rect=rect||artWrap.getBoundingClientRect();
  artFloating=true;
  artWrap.classList.add('radio-art-floating');
  /* Popover API umieszcza ten sam element w top layer bez zmiany jego
     rodzica DOM. Dzięki temu iframe YouTube nie jest odpinany ani restartowany,
     a pozycjonowanie fixed nie zależy od kontenerów i overflow rodziców. */
  if(typeof artWrap.showPopover==='function'){
   try{
    artWrap.setAttribute('popover','manual');
    artWrap.showPopover();
    artTopLayer=true;
   }catch(_){
    artWrap.removeAttribute('popover');
    artTopLayer=false;
   }
  }
  if(!artTopLayer)dock.classList.add('radio-art-floating-active');
  setArtBox(rect.left,rect.top,rect.width,rect.height);
 }
 function resetFloatingArt(){
  if(!artWrap)return;
  artFloating=false;
  if(artTopLayer){
   try{if(artWrap.matches(':popover-open'))artWrap.hidePopover();}catch(_){}
  }
  artTopLayer=false;
  artWrap.removeAttribute('popover');
  artWrap.classList.remove('radio-art-floating');
  dock.classList.remove('radio-art-floating-active');
  ['width','height','left','top','transform'].forEach(p=>artWrap.style.removeProperty(p));
  savedArtSize={width:150,height:84};
 }
 window.addEventListener('pageshow',resetFloatingArt);
 window.addEventListener('pagehide',resetFloatingArt);
 if(artWrap){
  let draggingArt=false,resizingArt=false,artStartX=0,artStartY=0,artStartW=150,artStartH=84,artStartLeft=0,artStartTop=0,activeArtPointer=null;
  function beginArtPointer(e,mode){
   if(e.button!==undefined&&e.button!==0)return;
   const rect=artWrap.getBoundingClientRect();
   e.preventDefault();e.stopPropagation();
   floatArt(rect);
   artStartX=e.clientX;artStartY=e.clientY;artStartLeft=rect.left;artStartTop=rect.top;
   artStartW=rect.width;artStartH=rect.height;activeArtPointer=e.pointerId;
   draggingArt=mode==='drag';resizingArt=mode==='resize';
   try{(mode==='resize'?artResizeHandle:artWrap).setPointerCapture(e.pointerId);}catch(_){}
   document.body.style.userSelect='none';
   document.body.style.cursor=mode==='resize'?'nwse-resize':'grabbing';
  }
  artWrap.addEventListener('pointerdown',e=>{
   if(e.target===artResizeHandle||e.target===artPositionReset||artResizeHandle?.contains(e.target)||artPositionReset?.contains(e.target))return;
   beginArtPointer(e,'drag');
  });
  artResizeHandle?.addEventListener('pointerdown',e=>beginArtPointer(e,'resize'));
  window.addEventListener('pointermove',e=>{
   if(activeArtPointer!==null&&e.pointerId!==activeArtPointer)return;
   const dx=e.clientX-artStartX,dy=e.clientY-artStartY;
   if(draggingArt){
    const left=Math.max(0,Math.min(window.innerWidth-artStartW,artStartLeft+dx));
    const top=Math.max(0,Math.min(window.innerHeight-artStartH,artStartTop+dy));
    setArtBox(left,top,artStartW,artStartH);
   }else if(resizingArt){
    /* Lewy górny uchwyt przesuwa się dokładnie za kursorem;
       przeciwległy prawy dolny narożnik pozostaje nieruchomy. */
    const right=artStartLeft+artStartW,bottom=artStartTop+artStartH;
    const left=Math.max(0,Math.min(right-artMinWidth,artStartLeft+dx));
    const top=Math.max(0,Math.min(bottom-artMinHeight,artStartTop+dy));
    setArtBox(left,top,right-left,bottom-top);
   }
  });
  const finishArtPointer=e=>{
   if(!draggingArt&&!resizingArt)return;
   if(e?.pointerId!==undefined&&activeArtPointer!==null&&e.pointerId!==activeArtPointer)return;
   draggingArt=false;resizingArt=false;activeArtPointer=null;
   document.body.style.userSelect='';document.body.style.cursor='';
  };
  window.addEventListener('pointerup',finishArtPointer);
  window.addEventListener('pointercancel',finishArtPointer);
  window.addEventListener('blur',()=>finishArtPointer());
 }
 artPositionReset?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();resetFloatingArt();});
 
 const radioSizeKey='mennicaRadioSizeV1';
 function clampRadioSize(width,height){return OSRS_RADIO_LAYOUT.clampRadioSize(width,height,window.innerWidth,window.innerHeight);}
 let savedRadioSize=null;
 try{const saved=JSON.parse(localStorage.getItem(radioSizeKey)||'null');if(saved&&Number.isFinite(saved.width)&&Number.isFinite(saved.height))savedRadioSize=clampRadioSize(saved.width,saved.height);}catch(_){}
 function applySavedRadioSize(){const size=savedRadioSize?clampRadioSize(savedRadioSize.width,savedRadioSize.height):clampRadioSize(Math.min(640,window.innerWidth-28),Math.min(680,window.innerHeight-24));dock.style.width=size.width+'px';dock.style.height=size.height+'px';dock.style.top='auto';dock.style.bottom='14px';}
 if(resizeHandle){
  let resizing=false,startX=0,startY=0,startWidth=0,startHeight=0;
  resizeHandle.addEventListener('pointerdown',e=>{
   if(dock.classList.contains('collapsed'))return;
   e.preventDefault();e.stopPropagation();resizing=true;
   startX=e.clientX;startY=e.clientY;startWidth=dock.getBoundingClientRect().width;startHeight=dock.getBoundingClientRect().height;
   document.body.style.userSelect='none';document.body.style.cursor='nwse-resize';
  });
  window.addEventListener('pointermove',e=>{
   if(!resizing)return;
   const size=clampRadioSize(startWidth+(startX-e.clientX),startHeight+(startY-e.clientY));
   dock.style.width=size.width+'px';dock.style.height=size.height+'px';
  });
  const finishResize=()=>{
   if(!resizing)return;resizing=false;document.body.style.userSelect='';document.body.style.cursor='';
   const size={width:Math.round(dock.getBoundingClientRect().width),height:Math.round(dock.getBoundingClientRect().height)};
   savedRadioSize=clampRadioSize(size.width,size.height);
   try{localStorage.setItem(radioSizeKey,JSON.stringify(size));}catch(_){}
  };
  window.addEventListener('pointerup',finishResize);window.addEventListener('pointercancel',finishResize);
  window.addEventListener('resize',()=>{if(!dock.style.width&&!dock.style.height)return;const size=clampRadioSize(dock.getBoundingClientRect().width,dock.getBoundingClientRect().height);dock.style.width=size.width+'px';dock.style.height=size.height+'px';});
 }
 function paintRadioPower(){if(!powerButton||!powerIndicator)return;powerButton.setAttribute('aria-pressed',String(userEnabled));powerButton.setAttribute('aria-label',userEnabled?'Wyłącz radio':'Włącz radio');powerButton.querySelector('.mennica-radio-power-label').textContent=userEnabled?'Wyłącz radio':'Włącz radio';powerIndicator.dataset.state=userEnabled?'on':'off';powerIndicator.setAttribute('aria-label',userEnabled?'Radio włączone':'Radio wyłączone');powerIndicator.title=userEnabled?'Radio włączone':'Radio wyłączone';}
 
 const dancerHost=$('radioDancers');
 const ratSprite='https://oldschool.runescape.wiki/w/Special:Redirect/file/Rat.png';
 const dancerArt=Array(5).fill(ratSprite);
 let dancerCount=-1;
 function layoutDancers(){
  if(!dancerHost)return;
  const rats=[...dancerHost.children],width=dancerHost.clientWidth,ratWidth=46;
  if(!rats.length||!width)return;
  const maxSlotCount=Math.max(rats.length,Math.floor(Math.max(0,width-ratWidth)/54)+1);
  const slotCount=Math.max(rats.length,Math.min(5,maxSlotCount));
  const step=slotCount>1?(width-ratWidth)/(slotCount-1):0;
  const slots=Array.from({length:slotCount},(_,i)=>i);
  for(let i=slots.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[slots[i],slots[j]]=[slots[j],slots[i]];}
  const chosen=slots.slice(0,rats.length).sort((a,b)=>a-b);
  rats.forEach((rat,i)=>{rat.style.left=Math.round(chosen[i]*step)+'px';rat.style.marginLeft='0';});
 }
 function paintDancers(count){
  if(!dancerHost)return;
  const amount=Math.min(5,Math.max(0,Number(count)||0));
  if(amount===dancerCount)return;
  dancerCount=amount;
  dancerHost.replaceChildren();
  for(let i=0;i<amount;i++){
   const img=document.createElement('img');img.className='mennica-radio-dancer';img.alt='';
   img.src=dancerArt[i];dancerHost.appendChild(img);
  }
  layoutDancers();
 }

 let lastListenerObservation=null,lastDisabledPresenceConfirmed=false,lastDisabledPresenceAt=null,lastConfirmedEnabledAt=null,lastPresenceRequestAt=null,lastPresenceSucceeded=false,presenceAttempt=0,presenceGeneration=0;
 function paintListenerStatus(count){const n=Math.max(0,Number(count)||0);lastListenerObservation={count:n,at:Date.now()};if(listenerCount)listenerCount.textContent=String(n);paintDancers(n);if(onlineStatus){const online=n>0;onlineStatus.textContent=online?'Radio Online':'Radio Offline';onlineStatus.dataset.state=online?'online':'offline';onlineStatus.setAttribute('aria-label',online?'Radio online — aktywni słuchacze: '+n:'Radio offline — brak aktywnych słuchaczy');}} const sharedHeartbeatKey='mennicaRadioHeartbeat:'+listenerClientId;
 function invalidateSharedHeartbeat(){try{localStorage.setItem(sharedHeartbeatKey+':generation',Date.now()+':'+Math.random());localStorage.removeItem(sharedHeartbeatKey);}catch(_){}}
 let activePresenceFlight=null;
 async function reportListenerPresence(periodic=false,explicit=false){
 const generation=presenceGeneration;
 if(periodic===true&&userEnabled&&activePresenceFlight?.generation===generation)return activePresenceFlight.promise;
 const promise=performListenerPresence(periodic,explicit);
 if(userEnabled){const flight={generation,promise};activePresenceFlight=flight;try{return await promise;}finally{if(activePresenceFlight===flight)activePresenceFlight=null;}}
 return promise;
 }
 async function performListenerPresence(periodic=false,explicit=false){
 const generation=presenceGeneration,attempt=++presenceAttempt;try{
 lastPresenceRequestAt=Date.now();lastPresenceSucceeded=false;
 const browserEnabled=updateBrowserTabPresence(userEnabled);
 // Keep explicit transitions and periodic cleanup while there are (or may be)
 // active listeners. A confirmed idle browser need not repeatedly delete its ID.
 if(window.OSRS_A11_IDLE_ALARM_ENABLED===true&&periodic===true&&!browserEnabled&&lastDisabledPresenceConfirmed&&lastListenerObservation?.count===0&&Date.now()-lastListenerObservation.at>=0&&Date.now()-lastListenerObservation.at<75000&&Number.isFinite(lastDisabledPresenceAt)&&Date.now()-lastDisabledPresenceAt>=0&&Date.now()-lastDisabledPresenceAt<300000&&radioRealtime?.isPresenceAlarmSupported?.()===true)return true;
 if(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true&&OSRS_RADIO_PRESENCE.shouldDeferIdleHeartbeat({periodic,browserEnabled,confirmed:lastDisabledPresenceConfirmed,observation:lastListenerObservation,now:Date.now(),lastConfirmedAt:lastDisabledPresenceAt,available:radioRealtime?.isAvailable()}))return true;
 if(window.OSRS_IDLE_HEARTBEAT_ENABLED===true&&OSRS_RADIO_PRESENCE.shouldSkipIdleHeartbeat({periodic,browserEnabled,confirmed:lastDisabledPresenceConfirmed,observation:lastListenerObservation,now:Date.now()}))return true;
 if(browserEnabled||periodic!==true)lastDisabledPresenceConfirmed=false;
 const send=async enabled=>{
 if(generation!==presenceGeneration||attempt!==presenceAttempt)return null;
 if(periodic===true&&enabled&&window.OSRS_PRESENCE_WS_ENABLED===true&&radioRealtime?.refreshPresence){
  const ack=await radioRealtime.refreshPresence(listenerClientId);
  if(ack)return ack;
  if(generation!==presenceGeneration||attempt!==presenceAttempt)return null;
  // HTTP fallback re-reads aggregate tab state; a delayed WS request cannot
  // create a removed session because server only updates existing rows.
  enabled=updateBrowserTabPresence(userEnabled);
 }
 const r=await radioFetch('/api/radio/listeners',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:listenerClientId,enabled,...(OSRS_RADIO_PRESENCE.canResume({enabled,explicit,lastConfirmedAt:lastConfirmedEnabledAt,now:Date.now()})?{resume:true}:{})}),cache:'no-store',...(window.OSRS_SHARED_HEARTBEAT_ENABLED===true?{signal:AbortSignal.timeout(8000)}:{})});if(!r.ok)throw Error('Presence request failed');return r.json();};
 let d;
 if(periodic===true&&window.OSRS_SHARED_HEARTBEAT_ENABLED===true&&typeof OSRS_RADIO_PRESENCE.reportSharedHeartbeat==='function'){
 d=await OSRS_RADIO_PRESENCE.reportSharedHeartbeat({storage:localStorage,locks:navigator.locks,key:sharedHeartbeatKey,clock:Date.now,readEnabled:()=>updateBrowserTabPresence(userEnabled),send});
 }else{invalidateSharedHeartbeat();d=await send(browserEnabled);}
 if(generation!==presenceGeneration||attempt!==presenceAttempt)return false;
 if(d?.success===true&&Number.isSafeInteger(d.count)&&d.count>=0)lastConfirmedEnabledAt=browserEnabled&&d.count>0?Date.now():null;
 if(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true){if(generation!==presenceGeneration)return false;if(d?.success!==true||!Number.isSafeInteger(d.count)||d.count<0)throw Error("Invalid presence response");}
 paintListenerStatus(d.count);lastDisabledPresenceConfirmed=!browserEnabled&&d?.success===true;if(lastDisabledPresenceConfirmed)lastDisabledPresenceAt=Date.now();if(generation===presenceGeneration&&attempt===presenceAttempt)lastPresenceSucceeded=d?.success===true&&Number.isSafeInteger(d.count)&&d.count>=0;return true;}catch(_){if(generation===presenceGeneration&&attempt===presenceAttempt)lastDisabledPresenceConfirmed=false;return false;}}
 function releaseRadioTabPresence(){
  presenceGeneration++;lastPresenceSucceeded=false;
  lastDisabledPresenceConfirmed=false;
  invalidateSharedHeartbeat();
  const browserEnabled=updateBrowserTabPresence(false);
  const payload=JSON.stringify({clientId:listenerClientId,enabled:browserEnabled});
  try{
   if(navigator.sendBeacon){navigator.sendBeacon('/api/radio/listeners',new Blob([payload],{type:'application/json'}));}
   else{radioFetch('/api/radio/listeners',{method:'POST',headers:{'Content-Type':'application/json'},body:payload,keepalive:true}).catch(()=>{});}
  }catch(_){}
 }
 window.addEventListener('pagehide',releaseRadioTabPresence);
 window.addEventListener('pageshow',event=>{if(event.persisted&&userEnabled){reportListenerPresence(true);return;}if(userEnabled&&lastPresenceSucceeded&&lastPresenceRequestAt!==null&&Date.now()-lastPresenceRequestAt>=0&&Date.now()-lastPresenceRequestAt<5000)return;reportListenerPresence();});
 // Background browsers can delay the 15 s interval past the server's 45 s lease.
 // Recover promptly on return, but do not add duplicate heartbeats on focus bursts.
 function recoverVisiblePresence(){if(userEnabled&&!document.hidden&&(lastPresenceRequestAt===null||Date.now()-lastPresenceRequestAt>=(lastPresenceSucceeded?15000:5000)))reportListenerPresence(true);}
 document.addEventListener('visibilitychange',recoverVisiblePresence);
 window.addEventListener('focus',recoverVisiblePresence);
 function setRadioEnabled(enabled){if(radioDiagnosticEnabled)radioDiagnosticTick();const changed=userEnabled!==!!enabled;if(changed){presenceGeneration++;lastConfirmedEnabledAt=null;lastPresenceSucceeded=false;}userEnabled=!!enabled;if(radioDiagnosticEnabled)radioDiagnosticTick();paintRadioPower();reportListenerPresence(false,changed);if(!player)return;if(!userEnabled){try{player.pauseVideo();}catch(_){}return;}if(!state.state?.video_id)return;try{const loadedId=player.getVideoData&&player.getVideoData().video_id;if(loadedId!==state.state.video_id||currentVideo!==state.state.video_id||currentStarted!==Number(state.state.started_at)){startTrack(state.state);return;}const target=expectedPosition();const current=player.getCurrentTime?player.getCurrentTime():0;if(Number.isFinite(current)&&Math.abs(current-target)>1.5){lastDriftCorrectionAt=Date.now();player.seekTo(target,true);}player.playVideo();}catch(_){startTrack(state.state);}}
 paintRadioPower();
 // Obie skrzynie korzystają z tego samego losowania Workera i wspólnego salda skipów.
 const chestBalance=$('radioChestSkipBalance'),chestHardBalance=$('radioChestHardSkipBalance');
 let clueSkipBalance=0,clueStandardSkipBalance=0,clueHardSkipBalance=0;

 function paintChestBalance(value,hardValue=clueHardSkipBalance){const balance=OSRS_RADIO_CHESTS.normalizeBalance(value,hardValue);clueStandardSkipBalance=balance.standard;clueHardSkipBalance=balance.hard;clueSkipBalance=balance.total;if(chestBalance)chestBalance.textContent=String(clueStandardSkipBalance);if(chestHardBalance)chestHardBalance.textContent=String(clueHardSkipBalance);}
 async function refreshClueBalance(){try{const r=await radioFetch('/api/clue/balance',{cache:'no-store',credentials:'same-origin'}),d=await readApi(r);paintChestBalance(d.balance,d.hardBalance);$('radioChestOpen').disabled=false;$('radioChestHardOpen').disabled=false;return true;}catch(_){$('radioChestOpen').disabled=true;$('radioChestHardOpen').disabled=true;return false;}}
 OSRS_RADIO_CHESTS.bindPanels($);
 function bindChestDraw(openId,resultId){
  const chestOpen=$(openId),chestResult=$(resultId);let lastDrawAt=0,drawInFlight=false;
  chestOpen?.addEventListener('click',async()=>{
   const now=Date.now();if(drawInFlight||now-lastDrawAt<1000||chestOpen.disabled)return;
   lastDrawAt=now;drawInFlight=true;chestOpen.disabled=true;
   const lootNumber=chestResult?.querySelector('.mennica-radio-chest-number'),lootOutcome=chestResult?.querySelector('.mennica-radio-chest-outcome');
   setTimeout(()=>{chestOpen.disabled=false;},1000);
   try{
    const r=await radioFetch('/api/clue/draw',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({chest:openId==='radioChestHardOpen'?'hard':'standard'})}),d=await readApi(r);
    if(lootNumber)lootNumber.textContent=String(d.number);
    if(lootOutcome)lootOutcome.textContent=d.won?(d.awarded?'WYGRANA! +1 SKIP':(openId==='radioChestHardOpen'?'LIMIT SKIPÓW 1/1':'LIMIT SKIPÓW 3/3')):'NIC';
    paintChestBalance(d.balance,d.hardBalance);
    chestResult?.classList.remove('is-visible','is-win');if(d.won)chestResult?.classList.add('is-win');
    chestResult?.setAttribute('aria-hidden','false');chestOpen.classList.remove('is-opening');void chestOpen.offsetWidth;chestOpen.classList.add('is-opening');
    void chestResult?.offsetWidth;chestResult?.classList.add('is-visible');
   }catch(err){feedback(err.message,true);}
   finally{drawInFlight=false;}
  });
 }
 bindChestDraw('radioChestOpen','radioChestResult');
 bindChestDraw('radioChestHardOpen','radioChestHardResult');
 powerButton?.addEventListener('click',()=>setRadioEnabled(!userEnabled));
 const feedback=(m,err=false)=>{const e=$('radioFeedback');e.textContent=m;e.style.color=err?'#ff9b80':'#cbb78f';};
 const readApi=OSRS_RADIO_API.readApi;
 const fmt=OSRS_RADIO_FORMAT.formatTime;
 function expectedPosition(){return OSRS_RADIO_CLOCK.expectedPosition(state.state,clockOffset,Date.now());}
  const DRIFT_MAX=1.5,DRIFT_COOLDOWN=4000;
  function syncPlayback(force){OSRS_RADIO_PLAYBACK.sync({player,userEnabled,track:state.state,currentVideo,currentStarted,lastDriftCorrectionAt,cooldown:DRIFT_COOLDOWN,maxDrift:DRIFT_MAX,force,expectedPosition,now:Date.now,playingState:()=>YT.PlayerState.PLAYING,onCorrection:time=>{lastDriftCorrectionAt=time;}});}
  function startTrack(t){if(!player||!t)return;const id=String(t.video_id||''),started=Number(t.started_at);if(!id||!Number.isFinite(started))return;if(currentVideo===id&&currentStarted===started){const loadedId=player.getVideoData&&player.getVideoData().video_id;const ps=player.getPlayerState?player.getPlayerState():-1;if(loadedId===id||pendingSeek?.videoId===id||ps===YT.PlayerState.PLAYING||ps===YT.PlayerState.BUFFERING||ps===YT.PlayerState.CUED||ps===YT.PlayerState.UNSTARTED)return;}const offset=expectedPosition();currentVideo=id;currentStarted=started;lastDriftCorrectionAt=0;pendingSeek={videoId:id,seconds:offset};player.loadVideoById({videoId:id,startSeconds:offset});}
 function resumeLocalPlayback(){if(!player||!state.state||!state.state.video_id)return;const loadedId=player.getVideoData&&player.getVideoData().video_id;if(loadedId!==state.state.video_id){startTrack(state.state);return;}const ps=player.getPlayerState?player.getPlayerState():-1;if(ps===YT.PlayerState.PAUSED||ps===YT.PlayerState.CUED||ps===YT.PlayerState.UNSTARTED){player.playVideo();}}
 function render(d){
  state=d||{state:null,queue:[]};state._receivedAt=Date.now();
  paintChestBalance(state.clueStandardSkipBalance??state.clueSkipBalance,state.clueHardSkipBalance??clueHardSkipBalance);
  const t=state.state&&state.state.video_id?state.state:null;
  OSRS_RADIO_TRACK.render({$,t,isAdmin,removeCurrentSong,banTrack});
  if(Number.isFinite(Number(state.listenerCount)))paintListenerStatus(state.listenerCount);
  OSRS_RADIO_QUEUE.render($('radioQueueList'),{state,userEnabled,clueSkipBalance,isAdmin,voteQueueSong,useClueSkip,removeSong,banTrack,reorderSongs});
  OSRS_RADIO_CONTROLS.renderSkip({$,state,userEnabled,t,clueSkipBalance});
  const artWrap=$('radioYoutubePlayer')?.parentElement;
  if(t){
   artWrap?.classList.remove('is-empty');
   if(t.video_id!==currentVideo||Number(t.started_at)!==currentStarted){if(userEnabled&&player)startTrack(t);}
  }else{
   currentVideo='';currentStarted=0;pendingSeek=null;
   artWrap?.classList.add('is-empty');
   if(player){try{player.stopVideo();player.clearVideo();}catch(_){}}
   $('radioTime').textContent='--:-- / --:--';$('radioProgress').style.width='0%';
  }
 }
 // R101: local, opt-in refresh trigger counters; no network or private values.
 const radioRefreshReasons=new Map();
 function radioRefreshDiagnostic(reason,outcome){const key=reason+':'+outcome;radioRefreshReasons.set(key,(radioRefreshReasons.get(key)||0)+1);}
 if(radioDiagnosticEnabled)setInterval(()=>{if(radioRefreshReasons.size)console.info('[Mennica radio refresh reasons]',Object.fromEntries(radioRefreshReasons));radioRefreshReasons.clear();},60000);
 let refreshPendingA8=false,refreshPendingManual=false,refreshFailedAt=0,refreshFailures=0;
 let lastRadioSnapshotAt=0;
 let radioRefreshFlight=null;
 // R103d: only acknowledge mutations observed before a successful snapshot starts.
 const radioMutationPending=new Set(),radioMutationRead=new Map();
 function observeRadioMutation(id){if(window.OSRS_R103_MUTATION_DEDUP_ENABLED!==true||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return;radioMutationPending.add(id);if(radioMutationPending.size>128)radioMutationPending.delete(radioMutationPending.values().next().value);}
 function radioMutationCovered(id){return window.OSRS_R103_MUTATION_DEDUP_ENABLED===true&&typeof id==='string'&&radioMutationRead.has(id)&&Date.now()-radioMutationRead.get(id)<10000;}

 // R103: batch only requests not yet dispatched; never suppress a later invalidation.
 let radioRefreshBatch=null;
 function refresh(background=false,reason='other'){
  if(window.OSRS_R103_REFRESH_BATCH_ENABLED!==true)return dispatchRadioRefresh(background,reason);
  if(radioDiagnosticEnabled)radioRefreshDiagnostic(reason,'batch-request');
  if(radioRefreshBatch){if(background!==true)radioRefreshBatch.background=false;if(radioRefreshBatch.reason==='polling-periodic'&&reason!=='polling-periodic')radioRefreshBatch.reason=reason;if(radioDiagnosticEnabled)radioRefreshDiagnostic(reason,'batched');return radioRefreshBatch.promise;}
  const batch={background,reason,promise:null};
  batch.promise=new Promise((resolve,reject)=>setTimeout(()=>{radioRefreshBatch=null;try{Promise.resolve(dispatchRadioRefresh(batch.background,batch.reason)).then(resolve,reject);}catch(error){reject(error);}},40));
  radioRefreshBatch=batch;return batch.promise;
 }
 function dispatchRadioRefresh(background=false,reason='other'){if(window.OSRS_R102_REFRESH_REUSE_ENABLED===true&&background===true&&reason==='polling-periodic'&&radioRefreshFlight){if(radioDiagnosticEnabled)radioRefreshDiagnostic(reason,'reused');return radioRefreshFlight;}if(radioDiagnosticEnabled)radioRefreshDiagnostic(reason,refreshInFlight?'overlap':'attempt');const wasInFlight=refreshInFlight;const flight=performRadioRefresh(background,reason);if(!wasInFlight&&refreshInFlight){radioRefreshFlight=flight;const clear=()=>{if(radioRefreshFlight===flight)radioRefreshFlight=null;};flight.then(clear,clear);}return flight;}
 async function performRadioRefresh(background=false,reason='other'){if(background===true&&userEnabled&&refreshFailures>0&&Date.now()<refreshFailedAt&&refreshFailedAt-Date.now()<=24000){if(radioDiagnosticEnabled)radioRefreshDiagnostic(reason,'backoff');return false;}if(refreshInFlight){if(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true){refreshPendingA8=true;if(radioDiagnosticEnabled)radioRefreshDiagnostic(reason,'queued');if(background!==true)refreshPendingManual=true;}return;}refreshInFlight=true;const observedMutations=[...radioMutationPending];try{if(radioDiagnosticEnabled)radioRefreshDiagnostic(reason,'sent');const t0=Date.now(),r=await radioFetch('/api/radio?clientId='+encodeURIComponent(listenerClientId),{cache:'no-store',credentials:'same-origin',...(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true?{signal:AbortSignal.timeout(10000)}:{})}),t1=Date.now(),d=await readApi(r);if(Number.isFinite(Number(d.serverNow))){const rtt=t1-t0,off=Number(d.serverNow)-(t0+t1)/2;if(rtt<=bestRtt*1.2||t1-bestRttAt>60000){if(rtt<bestRtt||t1-bestRttAt>60000)bestRtt=rtt;bestRttAt=t1;clockOffset=off;}}applyPairedNick(d.pairedNick);render(d);for(const id of observedMutations){radioMutationPending.delete(id);radioMutationRead.set(id,Date.now());}while(radioMutationRead.size>128)radioMutationRead.delete(radioMutationRead.keys().next().value);lastRadioSnapshotAt=Date.now();refreshFailures=0;refreshFailedAt=0;return true;}catch(e){if(userEnabled){refreshFailures=Math.min(4,refreshFailures+1);refreshFailedAt=Date.now()+3000*2**(refreshFailures-1);}feedback(e.message,true);return false;}finally{refreshInFlight=false;if(refreshPendingA8){const manual=refreshPendingManual;refreshPendingA8=false;refreshPendingManual=false;if(manual||!refreshFailures)void refresh(!manual,'pending-refresh');}}}
 let reorderInFlight=false;
 async function reorderSongs(before,order){
  if(reorderInFlight)return;
  if(!isAdmin||before.join()===order.join()){render(state);return;}
  reorderInFlight=true;let mutationId;const list=$('radioQueueList');list.dataset.reordering='true';
  try{const r=await radioFetch('/api/radio/reorder',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({before,order})});const d=await readApi(r);mutationId=d.mutationId;feedback('Zapisano kolejność utworów.');}
  catch(e){feedback(e.message,true);}
  finally{delete list.dataset.reordering;reorderInFlight=false;render(state);if(radioMutationCovered(mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('queue-reorder','mutation-covered');}else{observeRadioMutation(mutationId);await refresh(false,'queue-reorder');}}
 }
 async function removeSong(id){if(!confirm('Usunąć ten utwór z kolejki?'))return;try{const r=await radioFetch('/api/radio/admin',{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}),d=await readApi(r);feedback('Usunięto utwór z kolejki.');if(radioMutationCovered(d.mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('queue-remove','mutation-covered');}else{observeRadioMutation(d.mutationId);await refresh(false,'queue-remove');}}catch(e){feedback(e.message,true);}}
 async function banTrack(videoId,title){if(!isAdmin||!videoId)return;const label=String(title||'ten utwór');if(!confirm('Czy na pewno zbanować "'+label+'"? Utwór zostanie usunięty z radia i nie będzie można go ponownie dodać, dopóki go nie odbanujesz.'))return;try{const r=await radioFetch('/api/radio/admin',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'ban-track',videoId})});await readApi(r);feedback('Utwór został zbanowany.');if(radioMutationCovered(d.mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('queue-ban','mutation-covered');}else{observeRadioMutation(d.mutationId);await refresh(false,'queue-ban');}}catch(e){feedback(e.message,true);await refresh(false,'queue-ban');}}
 async function removeCurrentSong(){if(!isAdmin||!state.state?.video_id)return;if(!confirm('Usunąć aktualnie odtwarzany utwór i przejść do następnego?'))return;try{const r=await radioFetch('/api/radio/admin',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'remove-current'})});await readApi(r);feedback('Aktualny utwór usunięty.');if(radioMutationCovered(d.mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('remove-current','mutation-covered');}else{observeRadioMutation(d.mutationId);await refresh(false,'remove-current');}}catch(e){feedback(e.message,true);await refresh(false,'remove-current');}}
 let advanceInFlight=false,advanceKey='',advanceRetryAt=0,advanceConfirmed=false,advanceFailures=0;
 async function autoAdvance(){
  const track=state.state;
  if(!window.YT?.PlayerState||!OSRS_RADIO_PLAYBACK.ended({player,userEnabled,track,currentVideo,currentStarted,endedState:YT.PlayerState.ENDED,playingState:YT.PlayerState.PLAYING}))return;
  const videoId=track.video_id,startedAt=Number(track.started_at),key=videoId+':'+startedAt;
  if(advanceKey!==key){advanceKey=key;advanceRetryAt=0;advanceConfirmed=false;advanceFailures=0;}
  if(advanceInFlight||advanceConfirmed||Date.now()<advanceRetryAt)return;
  advanceInFlight=true;advanceRetryAt=Date.now()+1000;let deferredByTab=false;
  try{
   const transmit=()=>{const current=state.state;if(!current||current.video_id!==videoId||Number(current.started_at)!==startedAt)return null;return radioFetch('/api/radio/advance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({videoId,startedAt}),signal:AbortSignal.timeout(10000)});};
   const locks=window.navigator?.locks;
   let entered=false;
   const r=locks?.request?await locks.request('mennicaRadioAdvance:'+key,{ifAvailable:true},lock=>{entered=true;const current=state.state;return lock&&current?.video_id===videoId&&Number(current.started_at)===startedAt?transmit():null;}).catch(error=>{if(entered)throw error;return transmit();}):await transmit();
   if(!r){deferredByTab=true;advanceRetryAt=Date.now()+1000+Math.floor(Math.random()*250);return;}
   const d=await r.json();
   if((r.ok&&d.success)||(r.status===409&&d.stale)){if(r.ok&&d.success)observeRadioMutation(d.mutationId);if(advanceKey===key)advanceConfirmed=true;}
   else throw Error(d.error||'Nie udało się przełączyć utworu.');
  }catch(e){if(advanceKey===key){advanceFailures=Math.min(5,advanceFailures+1);advanceRetryAt=Date.now()+1000*2**(advanceFailures-1);}console.warn('Radio advance retry:',e.message);}
  finally{try{const current=state.state;const alreadyAdvanced=!current||current.video_id!==videoId||Number(current.started_at)!==startedAt;if(!alreadyAdvanced&&!deferredByTab){if(advanceConfirmed&&window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true&&radioRefreshFlight)await radioRefreshFlight;const latest=state.state;if(latest?.video_id===videoId&&Number(latest.started_at)===startedAt)await refresh(!advanceConfirmed,'auto-advance');}}finally{advanceInFlight=false;}}
 }
 window.onYouTubeIframeAPIReady=function(){player=new YT.Player('radioYoutubePlayer',{width:'200',height:'113',videoId:'',playerVars:{playsinline:1,rel:0,controls:0,disablekb:1,fs:0,iv_load_policy:3},events:{onReady:()=>{player.setVolume(Number($('radioVolume').value));if(userEnabled&&state.state?.video_id){const loadedId=player.getVideoData&&player.getVideoData().video_id;if(loadedId!==state.state.video_id)startTrack(state.state);}else{ $('radioYoutubePlayer')?.parentElement?.classList.add('is-empty');try{player.stopVideo();player.clearVideo();}catch(_){}}},onStateChange:e=>{if(radioDiagnosticEnabled)radioDiagnosticTick();if(e.data===YT.PlayerState.PLAYING){if(pendingSeek&&player&&player.getVideoData&&player.getVideoData().video_id===pendingSeek.videoId){pendingSeek=null;setTimeout(()=>syncPlayback(true),400);}else if(!pendingSeek)setTimeout(()=>syncPlayback(true),400);}if(e.data===YT.PlayerState.ENDED)autoAdvance();},onError:()=>feedback('Nie można odtworzyć tego filmu. Spróbuj innego linku.',true)}});};
  $('radioVolume').addEventListener('input',e=>{const volume=Number(e.target.value);$('radioVolumeValue').textContent=volume+'%';if(player)player.setVolume(volume);});
 async function voteQueueSong(queueId){try{const r=await radioFetch('/api/radio/queue-skip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:listenerClientId,queueId})}),d=await readApi(r);feedback(d.removed?'Wszyscy słuchacze zagłosowali — utwór usunięty z kolejki.':'Głos oddany: '+d.votes+'/'+d.listeners);if(radioMutationCovered(d.mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('queue-vote','mutation-covered');}else{observeRadioMutation(d.mutationId);await refresh(false,'queue-vote');}}catch(e){feedback(e.message,true);await refresh(false,'queue-vote');}}
 async function useClueSkip(action,queueId){
  if(!confirm(action==='skip'?'Zużyć 1 skip i natychmiast pominąć aktualny utwór?':'Zużyć 1 skip i usunąć ten utwór z kolejki?'))return;
  try{
   const r=await radioFetch('/api/clue/use',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,queueId,source:'chest'})}),d=await readApi(r);
   feedback(action==='skip'?'Utwór pominięty.':'Utwór usunięty z kolejki.');
   paintChestBalance(d.balance,d.hardBalance);await refresh(false,'clue-skip');
  }catch(e){feedback(e.message,true);await refresh(false,'clue-skip');}
 }
 $('radioSkipBtn').addEventListener('click',async()=>{if(!userEnabled||!state.state?.video_id)return;const b=$('radioSkipBtn');b.disabled=true;try{const r=await radioFetch('/api/radio/skip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:listenerClientId,videoId:state.state.video_id,startedAt:Number(state.state.started_at)})}),d=await readApi(r);feedback(d.skipped?'Wszyscy słuchacze zagłosowali — pomijam utwór.':'Głos oddany: '+d.votes+'/'+d.listeners);if(radioMutationCovered(d.mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('listener-skip','mutation-covered');}else{observeRadioMutation(d.mutationId);await refresh(false,'listener-skip');}}catch(e){feedback(e.message,true);await refresh(false,'listener-skip');}});
 $('radioDjSkipBtn')?.addEventListener('click',async()=>{if(!isAdmin||!state.state?.video_id)return;const b=$('radioDjSkipBtn');b.disabled=true;try{const r=await radioFetch('/api/radio/admin',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'skip'})}),d=await readApi(r);feedback(d.next?'DJ: pominięto utwór. Odtwarzam następny.':'DJ: utwór pominięty. Kolejka jest pusta.');if(radioMutationCovered(d.mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('dj-skip','mutation-covered');}else{observeRadioMutation(d.mutationId);await refresh(false,'dj-skip');}}catch(e){feedback(e.message,true);await refresh(false,'dj-skip');}finally{b.disabled=!isAdmin||!state.state?.video_id;}});
 $('radioEarnedSkipBtn')?.addEventListener('click',()=>{if(userEnabled&&state.state?.video_id&&clueSkipBalance>0)useClueSkip('skip',null);});
 form.addEventListener('submit',async e=>{e.preventDefault();const input=$('mennicaRadioUrl'),nickInput=$('mennicaRadioNick'),btn=$('radioAddBtn'),url=input.value.trim(),requestedBy=lockedRadioNick||nickInput.value.trim();if(!lockedRadioNick&&requestedBy.length<2){feedback('Wpisz nick (minimum 2 znaki).',true);nickInput.focus();return;}if(!url){feedback('Wklej link do YouTube.',true);input.focus();return;}btn.disabled=true;feedback('Sprawdzam film YouTube...');try{const r=await radioFetch('/api/radio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,requestedBy,clientId:listenerClientId})}),d=await readApi(r);input.value='';feedback('Dodano do kolejki: '+d.title);if(radioMutationCovered(d.mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('queue-add','mutation-covered');}else{observeRadioMutation(d.mutationId);await refresh(false,'queue-add');}}catch(e){feedback(e.message,true);}finally{btn.disabled=false;}});
 toggle.addEventListener('click',()=>{const c=dock.classList.toggle('collapsed');if(c){dock.style.removeProperty('width');dock.style.removeProperty('height');}else{applySavedRadioSize();}toggle.textContent=c?'+':'−';toggle.title=c?'Rozwiń radio':'Zwiń radio';toggle.setAttribute('aria-expanded',String(!c));toggle.setAttribute('aria-label',c?'Rozwiń radio':'Zwiń radio');});
 let adminRefreshSequence=0,adminEvents=null;
 const eventAuth=window.OSRS_AUTH_STATUS_EVENTS_ENABLED===true&&!!window.OSRS_ADMIN_STATUS?.createEventPoller;
 function applyAdminStatus(d){const wasDJ=isAdmin;isAdmin=!!d.isDJ;isSiteAdmin=!!d.isAdmin;const setup=$('radioDjPasswordAdmin');if(setup)setup.hidden=!isSiteAdmin;const bansLink=$('radioBansLink');if(bansLink)bansLink.hidden=!isAdmin;if(eventAuth&&typeof OSRS_TABS!=="undefined")OSRS_TABS.news?.applyServerAuth?.(isSiteAdmin);if(window.OSRS_AUTH_CHAT&&typeof window.OSRS_AUTH_CHAT.setDJChatAccess==='function')window.OSRS_AUTH_CHAT.setDJChatAccess(isAdmin&&!isSiteAdmin);if(wasDJ!==isAdmin)render(state);}
 async function refreshAdmin(fresh=true){const sequence=++adminRefreshSequence;try{const r=await (window.OSRS_ADMIN_STATUS?window.OSRS_ADMIN_STATUS.fetchStatus({fresh}):radioFetch('/api/admin/status',{cache:'no-store',credentials:'same-origin'})),d=await readApi(r);if(window.OSRS_ADMIN_HIDDEN_PAUSE_ENABLED===true&&sequence!==adminRefreshSequence)return;if(eventAuth&&(typeof d.isAdmin!=="boolean"||typeof d.isDJ!=="boolean"||(d.isAdmin&&!d.isDJ)))throw Error("Invalid authorization status");applyAdminStatus(d);const raw=r.headers.get("X-Mennica-Auth-Expires-In");return {ok:true,privileged:!!d.isDJ,expiresIn:raw!==null&&/^\d+$/.test(raw)?Number(raw):null};}catch(e){if(window.OSRS_ADMIN_HIDDEN_PAUSE_ENABLED!==true||sequence===adminRefreshSequence){if(eventAuth)applyAdminStatus({isAdmin:false,isDJ:false});feedback(e.message,true);}return {ok:false};}}
 if(eventAuth){
  adminEvents=window.OSRS_ADMIN_STATUS.createEventPoller({refresh:refreshAdmin});
  window.OSRS_RADIO_AUTH_REFRESH=()=>adminEvents.invalidate();
  window.OSRS_RADIO_AUTH_CHANGED=()=>adminEvents.sessionChanged();
  adminEvents.start();
 }else if(window.OSRS_ADMIN_HIDDEN_PAUSE_ENABLED===true)window.OSRS_RADIO_AUTH_REFRESH=()=>refreshAdmin(true);
 OSRS_RADIO_AUTH.bindPasswordForm({$,readApi,feedback,refreshAdmin:eventAuth?()=>adminEvents.sessionChanged():refreshAdmin});
 window.addEventListener('resize',layoutDancers,{passive:true});
 paintRadioPower();reportListenerPresence();$('radioChestOpen').disabled=true;$('radioChestHardOpen').disabled=true;const initialRealtimePolling=window.OSRS_REALTIME_RADIO_ENABLED===true&&window.OSRS_REALTIME&&window.OSRS_REALTIME_POLLING;
 refreshClueBalance().then(()=>{if(!eventAuth)return refreshAdmin().then(()=>{if(!initialRealtimePolling)return refresh(false,'initialization');});if(!initialRealtimePolling)return refresh(false,'initialization');});// Opt-in only: preserve the existing radio refresh schedule until all mutation
 // notifications and playback reconciliation have passed integration tests.
 if(window.OSRS_REALTIME_RADIO_ENABLED===true&&window.OSRS_REALTIME&&window.OSRS_REALTIME_POLLING){
  const polling=window.OSRS_REALTIME_POLLING.create({reportRefreshReason:true,refresh:(reason)=>refresh(true,reason==='periodic'?'polling-periodic':'polling'),fallbackMs:5000,failureBackoffMaxMs:30000,reuseInFlightOnDisconnect:true,healthyMs:window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true?60000:15000,retryOnError:window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true,healthySpreadMs:window.OSRS_REALTIME_POLL_SPREAD_ENABLED===true?2000:0});
  let radioRealtimeAvailable=false;
  const realtime=window.OSRS_PRESENCE_WS_ENABLED===true?window.OSRS_REALTIME:(window.OSRS_REALTIME_SHARED||window.OSRS_REALTIME);
  const client=realtime.createClient({radioOnly:realtime===window.OSRS_REALTIME&&window.OSRS_REALTIME_RADIO_SCOPE_ENABLED===true,onInvalidate(topic,mutationId){if(topic==="radio"){if(radioMutationCovered(mutationId)){if(radioDiagnosticEnabled)radioRefreshDiagnostic('ws-invalidate','mutation-covered');return;}observeRadioMutation(mutationId);if(radioDiagnosticEnabled)radioRefreshDiagnostic('ws-invalidate','signal');polling.invalidate();}},onAvailability(value){radioRealtimeAvailable=value===true;if(radioDiagnosticEnabled)radioRefreshDiagnostic(value===true?'ws-connected':'ws-disconnected','signal');polling.setAvailable(value);if(!value&&window.OSRS_A8_REQUEST_REDUCTION_ENABLED!==true)OSRS_RADIO_TELEMETRY.clearLease();},onAuthAvailability(value){adminEvents?.setAvailable(value);},onAuthInvalidate(){adminEvents?.invalidate();},onTelemetryLease(message){OSRS_RADIO_TELEMETRY.observeLease(message,state.state,Number.isFinite(bestRtt)?Date.now()+clockOffset:NaN);}});
  radioRealtime=client;
  polling.start();client.start();
  if(window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true)document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(!refreshInFlight&&(refreshFailures||Date.now()<lastRadioSnapshotAt||Date.now()-lastRadioSnapshotAt>=(userEnabled&&!radioRealtimeAvailable?5000:60000)))){if(radioDiagnosticEnabled)radioRefreshDiagnostic('visibility','signal');polling.invalidate();}});
 }else{setInterval(()=>refresh(true,'polling-periodic'),5000);}
 // Opt-in: retain frequent checks for privileged sessions and refresh on return.
 if(eventAuth){/* Event controller already started; no status interval. */}
 else if(window.OSRS_ADMIN_HIDDEN_PAUSE_ENABLED===true&&window.OSRS_ADMIN_STATUS?.createHiddenPausedPoller){
  window.OSRS_ADMIN_STATUS.createHiddenPausedPoller({refresh:refreshAdmin}).start();
 }else if(window.OSRS_ADAPTIVE_ADMIN_ENABLED===true){
 let adminPollTimer,adminPollPending=false;
 const pollAdmin=async()=>{clearTimeout(adminPollTimer);if(document.hidden||adminPollPending)return;adminPollPending=true;try{await refreshAdmin(false);}finally{adminPollPending=false;if(!document.hidden)adminPollTimer=setTimeout(pollAdmin,isAdmin||isSiteAdmin?10000:60000);}};
 adminPollTimer=setTimeout(pollAdmin,10000);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(adminPollTimer);else pollAdmin();});
 }else{setInterval(refreshAdmin,10000);}setInterval(()=>reportListenerPresence(true),15000);
 setInterval(()=>{OSRS_RADIO_PROGRESS.paint({player,track:state.state,$,fmt});autoAdvance();},250);
 setInterval(()=>syncPlayback(),2000);
 setInterval(()=>{if(radioDiagnosticEnabled)radioDiagnosticTick();OSRS_RADIO_TELEMETRY.report({player,track:state.state,playingState:()=>YT.PlayerState.PLAYING,send:radioFetch,reporterId:listenerTabId,enabled:userEnabled});},1000);
})();

