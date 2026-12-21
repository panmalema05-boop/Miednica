/* Same-document in-flight deduplication only. Never persist authorization data. */
(function(global){
 "use strict";
 let pending=null;
 function fetchStatus({fresh=false}={}){
  if(!fresh&&pending)return pending.then(response=>response.clone());
  const request=Promise.resolve().then(()=>global.fetch("/api/admin/status",{cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(10000)}));
  pending=request;
  const clear=()=>{if(pending===request)pending=null;};
  request.then(clear,clear);
  return request.then(response=>response.clone());
 }
 function invalidate(){pending=null;}
 // A7: pause status polls only while hidden; keep the existing 10s visible
 // cadence for every account. Revalidate on return, even if an old poll was
 // in flight. No cross-tab identity broadcast or persistent role cache.
 function createHiddenPausedPoller({refresh,intervalMs=10000,doc=global.document}){
  let active=false,running=false,resumePending=false,timer=null;
  function clear(){if(timer!==null){global.clearTimeout(timer);timer=null;}}
  function schedule(){clear();if(active&&!doc.hidden&&!running)timer=global.setTimeout(()=>{timer=null;void run(false);},intervalMs);}
  async function run(fresh){
   clear();
   if(!active||doc.hidden)return;
   if(running){if(fresh)resumePending=true;return;}
   running=true;
   try{await refresh(fresh);}catch{}finally{
    running=false;
    const resume=resumePending;
    resumePending=false;
    if(active&&!doc.hidden){if(resume)void run(true);else schedule();}
   }
  }
  function visibility(){clear();if(active&&!doc.hidden)void run(true);}
  function start(){if(active)return;active=true;doc.addEventListener("visibilitychange",visibility);schedule();}
  function stop(){active=false;resumePending=false;clear();doc.removeEventListener("visibilitychange",visibility);}
  return Object.freeze({start,stop});
 }
 global.OSRS_ADMIN_STATUS=Object.freeze({fetchStatus,invalidate,createHiddenPausedPoller});
})(window);
