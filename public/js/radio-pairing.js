/* RuneLite pairing lifecycle. Radio state and API callbacks are injected. */
const OSRS_RADIO_PAIRING = Object.freeze({
 create({isEnabled,listenerClientId,readApi,feedback}){
 let pendingPairCode=new URLSearchParams(location.search).get('mennicaPair')||'';
 const pairingChannel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('mennica-radio-pairing'):null;
 async function confirmPairCode(code){if(!code)return false;if(!window.confirm('Połączyć RuneLite ze stroną Mennicy? Parowanie umożliwia synchronizację nicków i rang klanu oraz pisanie na publicznym czacie strony pod nickiem z gry.'))return false;try{
 const r=await fetch('/api/radio/plugin/pair/confirm',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,clientId:listenerClientId}),cache:'no-store'});await readApi(r);pairingChannel?.postMessage({type:'pair-confirmed',code});if(pendingPairCode===code){pendingPairCode='';const cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('mennicaPair');history.replaceState({},'',cleanUrl);}window.dispatchEvent(new Event('mennica-radio-paired'));feedback('RuneLite połączony ze stroną Mennicy.');return true;}catch(e){feedback(e.message,true);return false;}}
 async function confirmPendingPair(){return confirmPairCode(pendingPairCode);}
 pairingChannel?.addEventListener('message',event=>{const data=event.data||{};if(data.type==='pair-request'&&isEnabled())confirmPairCode(String(data.code||''));if(data.type==='pair-confirmed'&&pendingPairCode&&data.code===pendingPairCode){pendingPairCode='';const cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('mennicaPair');history.replaceState({},'',cleanUrl);feedback('RuneLite połączony ze stroną Mennicy.');}});
 if(pendingPairCode)queueMicrotask(()=>confirmPendingPair());

 return Object.freeze({confirmPendingPair});
 }
});
