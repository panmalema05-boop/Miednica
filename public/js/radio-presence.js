/* Browser-tab presence bookkeeping. Storage and clock are explicit dependencies. */
const OSRS_RADIO_PRESENCE = Object.freeze({
 updateBrowserTabPresence(enabled,storage,listenerTabsKey,listenerTabId,clock){
  try{
   const now=clock(),tabs=JSON.parse(storage.getItem(listenerTabsKey)||'{}');
   Object.keys(tabs).forEach(id=>{if(!Number.isFinite(Number(tabs[id]))||Number(tabs[id])<now-45000)delete tabs[id];});
   if(enabled)tabs[listenerTabId]=now;else delete tabs[listenerTabId];
   storage.setItem(listenerTabsKey,JSON.stringify(tabs));
   return Object.keys(tabs).length>0;
  }catch(_){return !!enabled;}
 }
});
