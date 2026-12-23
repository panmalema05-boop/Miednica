/* Browser-tab presence bookkeeping. Storage and clock are explicit dependencies. */
const OSRS_RADIO_PRESENCE = Object.freeze({
 // A short recovery of a previously acknowledged browser session is not a new join.
 canResume({enabled,explicit,lastConfirmedAt,now}){
  return enabled===true&&explicit!==true&&Number.isFinite(lastConfirmedAt)&&Number.isFinite(now)&&now>=lastConfirmedAt&&now-lastConfirmedAt<=180000;
 },
 shouldSkipIdleHeartbeat({periodic,browserEnabled,confirmed,observation,now}){
  return periodic===true&&!browserEnabled&&confirmed===true&&observation?.count===0&&Number.isFinite(observation.at)&&now>=observation.at&&now-observation.at<20000;
 },
 // No active lease is omitted. Keep one HTTP reconciliation per minute
 // even in an empty radio: it also maintains legacy plugin end events.
 shouldDeferIdleHeartbeat({periodic,browserEnabled,confirmed,observation,now,lastConfirmedAt,available}){
  return periodic===true&&available===true&&!browserEnabled&&confirmed===true&&observation?.count===0&&Number.isFinite(observation.at)&&now>=observation.at&&now-observation.at<75000&&Number.isFinite(lastConfirmedAt)&&now>=lastConfirmedAt&&now-lastConfirmedAt<60000;
 },
 updateBrowserTabPresence(enabled,storage,listenerTabsKey,listenerTabId,clock){
  try{
   const now=clock(),tabs=JSON.parse(storage.getItem(listenerTabsKey)||'{}');
   Object.keys(tabs).forEach(id=>{if(!Number.isFinite(Number(tabs[id]))||Number(tabs[id])<now-45000)delete tabs[id];});
   if(enabled)tabs[listenerTabId]=now;else delete tabs[listenerTabId];
   storage.setItem(listenerTabsKey,JSON.stringify(tabs));
   return Object.keys(tabs).length>0;
  }catch(_){return !!enabled;}
 },
 // Prepared for opt-in integration: share only successful heartbeat responses for
 // the same browser identity and aggregate enabled state. No persistent tab leader.
 // send(enabled) must return the real API response or throw on failure.
 async reportSharedHeartbeat({storage,locks,key,clock,readEnabled,send}){
  const direct=()=>send(readEnabled());
  if(!locks||typeof locks.request!=='function')return direct();
  let entered=false;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),9000);
  try{
   return await locks.request(key,{signal:controller.signal},async lock=>{
    clearTimeout(timer);
    entered=true;
    if(!lock)return direct(); // an unavailable lock must never stop presence
    const enabled=readEnabled(),now=clock();
    let raw,generation;
    try{raw=storage.getItem(key);generation=storage.getItem(key+':generation');}catch(_){return send(enabled);}
    let previous;
    try{previous=JSON.parse(raw||'null');}catch(_){}
    if(previous&&previous.enabled===enabled&&Number.isFinite(previous.at)&&
       now>=previous.at&&now-previous.at<15000&&Number.isSafeInteger(previous.count)&&previous.count>=0){
     return {success:true,count:previous.count};
    }
    const result=await send(enabled);
    // Do not suppress a retry after HTTP/network failures or malformed responses.
    if(result?.success===true&&Number.isSafeInteger(result.count)&&result.count>=0){
     try{if(storage.getItem(key+':generation')===generation&&readEnabled()===enabled)storage.setItem(key,JSON.stringify({enabled,at:clock(),count:result.count}));}catch(_){}
    }
    return result;
   });
  }catch(error){
   if(entered)throw error;
   return direct();
  }finally{clearTimeout(timer);}
 }
});
