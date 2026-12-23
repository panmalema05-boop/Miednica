'use strict';
(()=>{
 const root=document.getElementById('mennicaBoss'), label=document.getElementById('bwTitle');
 const names={active:'',paused:'Wstrzymany',planned:'Zaplanowany',ended:'Zakończony'};
 const fmt=n=>n.toLocaleString('pl-PL');
 const box=document.createElement('aside');
 box.className='bw-detail';box.id='bwBossDetail';box.hidden=true;document.body.append(box);
 let round,opened,pinned=false,hideTimer,timer,loading=false;
 function hide(){clearTimeout(hideTimer);box.hidden=true;root.querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded','false');opened=null;pinned=false}
 function leave(){if(!pinned)hideTimer=setTimeout(hide,180)}
 box.onmouseenter=()=>clearTimeout(hideTimer);box.onmouseleave=leave;
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()});
 document.addEventListener('pointerdown',e=>{if(!box.contains(e.target)&&!root.contains(e.target))hide()});
 window.addEventListener('resize',hide);
 function detail(boss,card){
   clearTimeout(hideTimer);
   root.querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded','false');
   if(opened!==boss)box.hidden=true;
   opened=boss;
   const scroll=box.hidden?0:box.scrollTop;
   const previousList=box.querySelector('.bw-podium');
   const listScroll=box.hidden?0:previousList?.scrollTop||0;
   const focused=box.contains(document.activeElement)?document.activeElement:null;
   box.replaceChildren();
   const rows=round.scores.filter(x=>x.boss===boss);
   const total=rows.reduce((sum,row)=>sum+row.kc,0), goal=round.goals[boss];
   const date=(time,options)=>new Date(time).toLocaleString('pl-PL',{timeZone:'Europe/Warsaw',...options});
   const node=(tag,className,value)=>{
     const el=document.createElement(tag);
     if(className)el.className=className;
     if(value!==undefined)el.textContent=value;
     return el;
   };
   const planned=round.phase==='planned', ended=round.phase==='ended';
   const when=planned?round.start:round.end;
   const left=Math.max(0,when-Date.now());
   const duration=ms=>{
     const minutes=Math.ceil(ms/60000);
     if(minutes<60)return minutes+' min';
     const hours=Math.floor(minutes/60);
     if(hours<24)return hours+' h '+minutes%60+' min';
     return Math.floor(hours/24)+' d '+hours%24+' h';
   };
   const remaining=Math.max(0,goal-total);
   const stats=node('div','bw-stats');
   function metric(title,value){
     const cell=node('div');
     cell.append(node('small','',title),node('b','',value));
     stats.append(cell);
   }
   metric(total>=goal?'Cel':ended?'Zabrakło':'Do celu',remaining?fmt(remaining)+' KC':'Osiągnięty');
   if(round.phase==='active'&&remaining&&left){
     const period=left<86400000?3600000:86400000;
     const rate=Math.ceil(remaining*period/Math.max(60000,left));
     metric('Potrzeba',fmt(rate)+(period===3600000?' KC/h':' KC/d'));
   }else{
     metric('Średnio / gracza',rows.length?fmt(Math.round(total/rows.length))+' KC':'—');
   }
   const deadline=date(when,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
   metric(planned?'Do startu':ended?'Koniec':round.phase==='paused'?'Pauza · koniec za' :'Do końca',
     ended?deadline:duration(left));
   stats.lastChild.title=(planned?'Start ':'Koniec ')+deadline;
   box.setAttribute('aria-label',boss+' — szczegóły konkursu');
   box.append(stats);
   if(rows.length){
     const podium=node('ol','bw-podium');
     podium.setAttribute('aria-label','Ranking graczy');
     const heading=node('div','bw-columns');
     heading.append(node('span','','Gracze · '+fmt(rows.length)),node('span','','Udział'),node('span','','KC'));
     box.append(heading);
     podium.tabIndex=0;
     rows.forEach((row,index)=>{
       const item=node('li');
       const share=100*row.kc/total;
       const name=node('span','bw-nick');
       window.OSRS_CLAN_RANKS.set(name,row.player);
       name.style.setProperty('--share',share+'%');
       item.append(node('i','',index+1),name,node('span','bw-share',share<1?'<1%':share>99.9&&row.kc<total?'>99,9%':fmt(Math.round(share*10)/10)+'%'),node('b','',fmt(row.kc)));
       podium.append(item);
     });
     box.append(podium);
   }
   const recent=round.recent.filter(x=>x.boss===boss);
   const foot=node('div','bw-recent');
   if(recent.length){
     const visible=pinned?recent:[recent[0]];
     visible.forEach((x,index)=>{
       const stamp=node('time','',date(x.ts,{hour:'2-digit',minute:'2-digit'}));
       stamp.title=date(x.ts,{dateStyle:'medium',timeStyle:'short'});
       stamp.dateTime=new Date(x.ts).toISOString();
       const player=node('b');window.OSRS_CLAN_RANKS.set(player,x.player);
       foot.append(node('span','',index?'':'Ostatnie KC'),player,stamp);
     });
   }
   if(pinned||!recent.length){
     foot.append(node('span','',planned?'Start':'Koniec'),node('time','bw-date',deadline));
   }
   if(pinned){
     const close=node('button','','Zamknij');
     close.type='button';
     close.onclick=()=>{hide();card.focus()};
     foot.append(close);
   }
   box.append(foot);
   card.setAttribute('aria-expanded','true');
   box.hidden=false;
   position(card);
   const list=box.querySelector('.bw-podium');
   if(list)list.scrollTop=listScroll;
   if(focused){
     const target=focused===previousList?list:box.querySelector('button');
     target?.focus({preventScroll:true});
   }
   box.scrollTop=scroll;
 }
 function position(card){
   const r=card.getBoundingClientRect();
   if(r.bottom<0||r.top>innerHeight)return hide();
   const below=innerHeight-r.bottom-8, above=r.top-8;
   box.style.width=Math.min(innerWidth-16,Math.max(312,Math.min(388,r.width-16)))+'px';
   box.style.maxHeight=Math.max(0,above,below)+'px';
   const up=box.offsetHeight>below&&above>below;
   box.dataset.side=up?'above':'below';
   const left=r.left+(r.width-box.offsetWidth)/2;
   box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,left))+'px';
   box.style.top=(up?r.top-box.offsetHeight:r.bottom)+'px';
 }
 window.addEventListener('scroll',()=>{
   const card=root.querySelector('[aria-expanded="true"]');
   if(card)position(card);
 },{passive:true});
 function render(next){
   if(!round||round.id!==next?.id||!next){hide();root.replaceChildren()}
   round=next;
   label.textContent=round?round.title+(names[round.phase]?' · '+names[round.phase]:''):'Boss tygodnia';
   if(!round){root.innerHTML='<div class="bw-note">Brak aktywnego wyzwania</div>';return}
   for(const [boss,goal] of Object.entries(round.goals)){
     let card=root.querySelector('[data-name="'+boss+'"]');
     if(!card){
       card=document.createElement('button');card.type='button';card.className='bw-card';card.dataset.name=boss;
       card.setAttribute('aria-controls',box.id);
       card.setAttribute('aria-expanded','false');
       card.innerHTML='<img alt=""><span class="bw-copy"><span class="bw-top"><strong></strong><span></span></span><span class="bw-track"><i></i><b></b></span></span>';
       card.querySelector('img').src='/boss-week/'+boss+'.png';
       card.querySelector('strong').textContent=boss;
       card.onmouseenter=()=>{if(!pinned)detail(boss,card)};
       card.onmouseleave=leave;
       card.onclick=()=>{if(pinned&&opened===boss)return hide();pinned=true;detail(boss,card)};
       root.append(card);
     }
     const total=round.scores.filter(x=>x.boss===boss).reduce((s,x)=>s+x.kc,0);
     const ratio=Math.min(1,total/goal);
     card.querySelector('.bw-top span').textContent=fmt(total)+' / '+fmt(goal)+' KC';
     card.querySelector('i').style.transform='scaleX('+ratio+')';
     card.querySelector('b').textContent=ratio===1?'✓ Cel osiągnięty':Math.floor(ratio*100)+'%';
     if(opened===boss)detail(boss,card);
   }
 }
 let realtimeAvailable=false,realtimePending=false,realtimeRecoveryPending=false,lastSuccess=0;
 const realtimeEnabled=window.OSRS_REALTIME_BOSS_WEEK_ENABLED===true;
 const shared=window.OSRS_A8_REQUEST_REDUCTION_ENABLED===true&&window.OSRS_PUBLIC_DISCORD?.createReader("boss");
 async function refresh(){
   clearTimeout(timer);
   if(document.hidden)return;
   if(loading){if(realtimeEnabled)realtimePending=true;return;}
   loading=true;
   realtimePending=false;
   if(realtimeAvailable)realtimeRecoveryPending=false;
   try{
     const payload=shared?await shared.read():await (async()=>{
       const r=await fetch('/api/boss-week',{cache:'no-store',signal:AbortSignal.timeout(10000)});
       if(!r.ok)throw Error();
       return r.json();
     })();
     render(payload.round);lastSuccess=Date.now();
   }catch{label.textContent='Boss tygodnia · brak połączenia';if(!round)root.textContent='Nie udało się pobrać wyników.'}
   finally{loading=false;if(!document.hidden){const delay=realtimePending?0:300000;realtimePending=false;timer=setTimeout(refresh,delay)}}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);return;}const age=Date.now()-lastSuccess;if(realtimePending||(realtimeAvailable&&realtimeRecoveryPending)||!lastSuccess||age<0||age>=300000){refresh();}else if(!loading){clearTimeout(timer);timer=setTimeout(refresh,300000-age);}});refresh();
 if(realtimeEnabled){const factory=window.OSRS_REALTIME_SHARED||window.OSRS_REALTIME;if(factory){const client=factory.createClient({onInvalidate(topic){if(topic==='boss-week'){if(document.hidden){realtimePending=true;return;}refresh();}},onAvailability(value){const changed=realtimeAvailable!==value;realtimeAvailable=value;if(!changed)return;if(!value){realtimeRecoveryPending=true;return;}if(realtimeRecoveryPending&&!document.hidden){realtimeRecoveryPending=false;refresh();}}});client.start();}}
})();
