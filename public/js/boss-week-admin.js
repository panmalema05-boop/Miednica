'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const names=["Scurrius","Zulrah","Vorkath","Giant Mole","Dagannoth Supreme","Dagannoth Rex","Dagannoth Prime","Sarachnis","Kalphite Queen","Kree'arra","Commander Zilyana","General Graardor","K'ril Tsutsaroth","The Hueycoatl","Corporeal Beast","Nex","Chaos Fanatic","Scorpia","King Black Dragon","Chaos Elemental","Callisto","Venenatis"];
 const fmt=n=>n.toLocaleString('pl-PL');
 const zone='Europe/Warsaw';
 const date=t=>new Date(t).toLocaleString('sv-SE',{timeZone:zone}).slice(0,16).replace(' ','T');
 function parse(value){
   const t=Date.parse(value+'Z');
   if(!Number.isFinite(t))return null;
   const options=[t-3600000,t-7200000].filter(x=>date(x)===value);
   return options.length===1?options[0]:null;
 }
 const status={planned:'Zaplanowany',paused:'Wstrzymany',active:'Aktywny',ended:'Zakończony'};
 let data,round,busy=false;
 const api='/api/boss-week/admin';
 const message=t=>$('message').textContent=t;
 const row=(id,fields,playerIndex)=>{
   const tr=$(id).insertRow();
   fields.forEach((v,i)=>{const cell=tr.insertCell();if(i===playerIndex)window.OSRS_CLAN_RANKS.set(cell,v);else cell.textContent=v??'';});
 };
 names.forEach((name,i)=>{
   const line=document.createElement('label');line.className='bw-boss-option';
   line.innerHTML='<input type="checkbox" '+(i<3?'checked ':'')+'id="use'+i+'"><img alt="" loading="lazy" src="/boss-week/'+name+'.png"><span>'+name+'</span><input aria-label="Cel KC dla '+name+'" type="number" min="1" max="10000000" id="goal'+i+'" value="'+([1000,500,400][i]??100)+'">';
   const selected=line.querySelector('input[type="checkbox"]'), goal=line.querySelector('input[type="number"]');
   const sync=()=>{goal.disabled=!selected.checked;goal.required=selected.checked};
   selected.addEventListener('change',sync);
   sync();
   $('bosses').append(line);
 });
 $('start').value=date(Date.now());$('end').value=date(Date.now()+604800000);
 async function request(url,opts){
   const r=await fetch(url,opts);const body=await r.json();
   if(!r.ok)throw Error(body.error||'Błąd serwera');
   return body;
 }
 async function load(id){
   data=await request(api+(id?'?id='+encodeURIComponent(id):''));
   round=data.round;
   $('rounds').replaceChildren(...data.rounds.map(c=>new Option(c.title+' · '+date(c.start).slice(0,10),c.id,false,c.id===round?.id)));
   const info=$('info');
   info.replaceChildren();
   if(round){
     for(const [text,kind] of [[status[round.phase],round.phase],[round.hidden?'Ukryty':'Widoczny',''],['Start: '+date(round.start).replace('T',' '),''],['Koniec: '+date(round.end).replace('T',' '),'']]){
       const item=document.createElement('span');
       item.textContent=text;
       if(kind)item.dataset.phase=kind;
       info.append(item);
     }
   }else info.textContent='Utwórz pierwsze wyzwanie.';
   $('controls').hidden=$('scores').hidden=!round;
   $('goals').replaceChildren();
   if(!round)return;
   const ended=round.phase==='ended';
   for(const id of ['pause','finish','extend','adjust','reset'])$(id).hidden=ended;
   $('pause').textContent=round.paused?'Wznów':'Wstrzymaj';
   $('visibility').textContent=round.hidden?'Pokaż':'Ukryj';
   $('boss').replaceChildren(...Object.keys(round.goals).map(n=>new Option(n,n)));
   for(const [boss,goal] of Object.entries(round.goals)){
     const sum=round.scores.filter(x=>x.boss===boss).reduce((s,x)=>s+x.kc,0);
     const line=document.createElement('div');
     line.className='bw-goal';
     line.dataset.name=boss;
     const portrait=document.createElement('img');
     portrait.src='/boss-week/'+boss+'.png';
     portrait.alt='';
     const name=document.createElement('strong');
     name.textContent=boss;
     const score=document.createElement('span');
     score.textContent=fmt(sum)+' / '+fmt(goal)+' KC';
     const progress=document.createElement('progress');
     progress.max=goal;
     progress.value=Math.min(sum,goal);
     progress.setAttribute('aria-label','Postęp KC dla '+boss);
     line.append(portrait,name,score,progress);
     if(!ended){
       const btn=document.createElement('button');btn.textContent='Zmień cel';
       btn.onclick=()=>{const v=prompt('Nowy cel KC dla '+boss,goal);if(v)save('goal',{boss,goal:Number(v)})};
       line.append(btn);
     }
     $('goals').append(line);
   }
   $('ranking').replaceChildren();$('history').replaceChildren();
   round.scores.forEach(x=>row('ranking',[x.player,x.boss,fmt(x.kc)],0));
   data.history.forEach(x=>row('history',[date(x.ts).replace('T',' '),x.player,x.boss,x.delta||'',x.reason],1));
 }
 async function save(action,extra={}){
   if(busy||!data)return;
   busy=true;
   try{
     const r=await request(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:round?.id,rev:data.rev,...extra})});
     await load(r.id);message('Zapisano zmiany.');
   }catch(e){message(e.message)}finally{busy=false}
 }
 $('rounds').onchange=$('refresh').onclick=()=>load($('rounds').value).catch(e=>message(e.message));
 $('create').onsubmit=e=>{
   e.preventDefault();
   const goals={};names.forEach((n,i)=>{if($('use'+i).checked)goals[n]=Number($('goal'+i).value)});
   const start=parse($('start').value),end=parse($('end').value);
   if(!start||!end)return message('Wybierz jednoznaczną godzinę w Warszawie.');
   save('create',{title:$('title').value,goals,start,end});
 };
 $('adjust').onsubmit=e=>{
   e.preventDefault();
   if(confirm('Zapisać korektę wyniku?'))save('adjust',{boss:$('boss').value,player:$('player').value,reason:$('reason').value,delta:Number($('delta').value)});
 };
 for(const action of ['visibility','pause','finish','reset'])$(action).onclick=()=>{
   if(action==='finish'&&!confirm('Zamknąć konkurs i zablokować wynik?'))return;
   if(action==='reset'&&!confirm('Zarchiwizować wynik i rozpocząć nową rundę od zera?'))return;
   save(action);
 };
 $('extend').onclick=()=>{const v=prompt('Nowy koniec w Warszawie (RRRR-MM-DDTGG:MM)',date(round.end));if(v)save('extend',{end:parse(v)})};
 $('csv').onclick=()=>{
   const csv=['Gracz;Boss;KC',...round.scores.map(x=>[x.player.replace(/^-/,"'-"),x.boss,x.kc].join(';'))].join('\r\n');
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='mennica-kc.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 };
 const rosterPanel=document.createElement('section');
 rosterPanel.id='bw-roster';
 rosterPanel.innerHTML='<div class="bw-flex"><h2>Synchronizacja klanowiczów</h2><button type="button" id="bw-roster-refresh">Odśwież listę</button></div><p id="bw-roster-status" role="status">Ładowanie…</p><input id="bw-roster-search" type="search" placeholder="Szukaj nicku lub rangi" aria-label="Szukaj klanowicza"><div class="scroll"><table><thead><tr><th>Nick</th><th>Ranga</th></tr></thead><tbody id="bw-roster-rows"></tbody></table></div>';
 $('scores').after(rosterPanel);
 let roster=[];
 function renderRoster(){
   const query=$('bw-roster-search').value.trim().toLowerCase();
   const body=$('bw-roster-rows');body.replaceChildren();
   for(const member of roster.filter(m=>(m.name+' '+m.rank).toLowerCase().includes(query))){
     const tr=body.insertRow(),nick=tr.insertCell(),rank=tr.insertCell();
     const src=window.OSRS_CLAN_RANKS.iconUrl(member.rank);
     if(src){const img=document.createElement('img');img.src=src;img.alt='';img.className='bw-roster-icon';nick.append(img);}
     nick.append(document.createTextNode(member.name));rank.textContent=member.rank;
   }
 }
 async function loadRoster(){
   const btn=$('bw-roster-refresh');btn.disabled=true;
   try{
     const result=await request('/api/clan/roster?admin=1',{cache:'no-store'});
     roster=result.members;
     $('bw-roster-status').textContent=(result.source==='plugin'?'RuneLite':'Lista awaryjna — brak synchronizacji')+' · '+roster.length+' klanowiczów · '+(result.syncedAt?'Ostatnia synchronizacja: '+new Date(result.syncedAt).toLocaleString('pl-PL',{timeZone:zone}):'Brak zapisanej daty synchronizacji');
     renderRoster();
   }catch(e){$('bw-roster-status').textContent='Nie udało się odświeżyć: '+e.message; }
   finally{btn.disabled=false;}
 }
 $('bw-roster-search').oninput=renderRoster;
 $('bw-roster-refresh').onclick=loadRoster;

 const layout=document.querySelector('.bw-admin-layout');
 const tabs=document.createElement('nav');tabs.className='bw-diagnostic-tabs';tabs.setAttribute('aria-label','Panel Bossa Tygodnia');
 tabs.innerHTML='<button type="button" aria-pressed="true">Boss tygodnia</button><button type="button" aria-pressed="false">Diagnostyka HTTPS</button>';
 const panel=document.createElement('section');panel.id='bw-diagnostics';panel.hidden=true;
 panel.innerHTML='<h2>Diagnostyka HTTPS</h2><p>Pomiar ruchu API docierającego do Workera. Źródła rozpoznawane orientacyjnie. D1: pomiar SQL eksperymentalny, domyślnie wyłączony. Brak danych nie oznacza zera operacji. Pierwsze 5 sekund może być niepełne.</p><div class="bw-flex"><label>Czas pomiaru <select id="diag-minutes"><option>5</option><option selected>15</option><option>30</option><option>60</option></select> min</label><button id="diag-start">Rozpocznij</button><button id="diag-stop">Zatrzymaj</button><button id="diag-refresh">Odśwież</button><button id="diag-export">Eksport JSON</button></div><p id="diag-status" role="status"></p><div class="bw-diag-summary" id="diag-summary"></div><div class="scroll"><table><thead><tr><th>Źródło / metoda / endpoint / status</th><th>Liczba</th><th>SQL</th><th>Odczytane wiersze</th><th>Zapisane wiersze</th><th>Brak metadanych</th><th>Błędy SQL</th></tr></thead><tbody id="diag-rows"></tbody></table></div><h3>Największe skoki ruchu API / 5 s</h3><p id="diag-peak-note"></p><div class="scroll"><table><thead><tr><th>Od startu</th><th>Łącznie HTTP + WS</th><th>Główne źródła</th></tr></thead><tbody id="diag-peaks"></tbody></table></div>';
 layout.before(tabs,panel);
 let diagnosticData=null,diagnosticBusy=false,diagnosticSocket=null,diagnosticRetry=null,diagnosticFailures=0;
 function disconnectDiagnostic(){clearTimeout(diagnosticRetry);diagnosticRetry=null;const old=diagnosticSocket;diagnosticSocket=null;if(old)old.close();}
 function connectDiagnostic(){
   if(panel.hidden||document.hidden||diagnosticSocket)return;
   const url=new URL("/api/boss-week/diagnostics",location.href);url.protocol=location.protocol==="https:"?"wss:":"ws:";
   const socket=new WebSocket(url);diagnosticSocket=socket;
   socket.onmessage=e=>{if(socket!==diagnosticSocket)return;try{const m=JSON.parse(e.data);if(m.type==="diagnostic"){diagnosticFailures=0;renderDiagnostic(m.data);}}catch{}};
   socket.onclose=e=>{if(socket!==diagnosticSocket)return;diagnosticSocket=null;if(panel.hidden||document.hidden)return;if(e.code===1008&&e.reason!=="Authorization expired")return;diagnosticFailures=Math.min(5,diagnosticFailures+1);diagnosticRetry=setTimeout(connectDiagnostic,Math.min(60000,2000*2**(diagnosticFailures-1)));};
 }
 document.addEventListener("visibilitychange",()=>{if(document.hidden)disconnectDiagnostic();else if(!panel.hidden)connectDiagnostic();});
 window.addEventListener("pagehide",disconnectDiagnostic);
 const [bossTab,diagTab]=tabs.querySelectorAll('button');
 function showDiagnostic(show){layout.hidden=show;panel.hidden=!show;bossTab.setAttribute('aria-pressed',String(!show));diagTab.setAttribute('aria-pressed',String(show));if(show){diagnosticFailures=0;connectDiagnostic();}else disconnectDiagnostic();}
 bossTab.onclick=()=>showDiagnostic(false);diagTab.onclick=()=>showDiagnostic(true);
 function renderDiagnostic(d){
   diagnosticData=d;
   $('diag-status').textContent=d?(d.active?'Pomiar trwa':'Pomiar zakończony'):'Brak pomiaru';
   $('diag-summary').textContent=d?'HTTP: '+(d.http??d.total)+' · Próby WS: '+(d.upgrades??0)+' · HTTP/min: '+((d.http??d.total)*60000/Math.max(1000,d.elapsedMs)).toFixed(1)+' · Szczyt/5 s: '+Math.max(0,...Object.values(d.buckets)):'';
   $('diag-peaks').replaceChildren();
   $('diag-peak-note').textContent=!d?.endpointBuckets?'Brak szczegółowego rozkładu dla tego pomiaru.':d.endpointBucketOmitted?'Limit szczegółów: pominięte przypisania '+d.endpointBucketOmitted:'Rozkład według źródła, metody i endpointu.';
   if(d?.endpointBuckets){
    for(const [bucket,total] of Object.entries(d.buckets||{}).sort((a,b)=>b[1]-a[1]||Number(a[0])-Number(b[0])).slice(0,10)){
     const sources=Object.entries(d.endpointBuckets).map(([key,cells])=>[key,cells[bucket]||0]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
     const tr=document.createElement('tr');for(const v of [Number(bucket)*5+' s',total,sources.slice(0,5).map(([key,n])=>key+': '+n).join(' · ')||'—']){const td=document.createElement('td');td.textContent=String(v);tr.append(td);}$('diag-peaks').append(tr);
    }
   }
   $('diag-rows').replaceChildren();
   for(const [key,count] of Object.entries(d?.rows||{}).sort((a,b)=>b[1]-a[1])){const m=d.d1?.[key];const tr=document.createElement('tr');for(const v of [key,count,m?.statements??'—',m?.rowsRead??'—',m?.rowsWritten??'—',m?.unreported??'—',m?.errors??'—']){const td=document.createElement('td');td.textContent=String(v);tr.append(td);}$('diag-rows').append(tr);}
   $('diag-start').disabled=!!d?.active;$('diag-stop').disabled=!d?.active;$('diag-export').disabled=!d;
 }
 async function readDiagnostic(action){
   if(diagnosticBusy)return;diagnosticBusy=true;
   try{renderDiagnostic(await request('/api/boss-week/diagnostics',action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{cache:'no-store'}));}
   catch(e){$('diag-status').textContent=e.message;}finally{diagnosticBusy=false;}
 }
 $('diag-start').onclick=()=>readDiagnostic({action:'start',minutes:Number($('diag-minutes').value)});
 $('diag-stop').onclick=()=>readDiagnostic({action:'stop'});
 $('diag-refresh').onclick=()=>readDiagnostic();
 $('diag-export').onclick=()=>{if(!diagnosticData)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(diagnosticData,null,2)],{type:'application/json'}));a.download='mennica-diagnostyka.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
 loadRoster();
 load().catch(e=>message(e.message));
})();