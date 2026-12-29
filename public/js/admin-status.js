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
 // A7b: private status stays in this document. Only constant invalidation
 // hints cross the local channel; a hint never sets a role.
 function createEventPoller({refresh,doc=global.document,fallbackMs=60000}){
  let active=false,available=false,running=false,pending=false,timer=null,channel=null;
  let expiry=null,readOk=false,lastReadAt=null,dirty=true;
  let initialTimer=null;
  function clearInitial(){if(initialTimer!==null){global.clearTimeout(initialTimer);initialTimer=null;}}
  function clear(){if(timer!==null){global.clearTimeout(timer);timer=null;}}
  function schedule(){
   clear();if(!active||doc.hidden||running)return;
   let delay=available&&readOk&&channel?Infinity:fallbackMs;
   if(expiry!==null)delay=Math.min(delay,Math.max(250,expiry-Date.now()+250));
   if(Number.isFinite(delay))timer=global.setTimeout(()=>{timer=null;void run();},delay);
  }
  async function run(){
   clearInitial();clear();if(!active||doc.hidden)return;
   if(running){pending=true;return;}
   running=true;dirty=false;
   try{
    const result=await refresh(true);
    readOk=result?.ok===true&&Number.isSafeInteger(result.expiresIn)&&result.expiresIn>=0&&result.expiresIn<=43200000&&(result.privileged||result.expiresIn===0);
    expiry=readOk&&result.privileged?Date.now()+result.expiresIn:null;
    lastReadAt=readOk?Date.now():null;
   }catch{readOk=false;expiry=null;lastReadAt=null;}
   finally{running=false;const again=pending;pending=false;if(active&&!doc.hidden&&again)void run();else schedule();}
  }
  function invalidate(){clearInitial();dirty=true;if(active&&!doc.hidden)void run();}
  function visibility(){
   clear();if(!active||doc.hidden)return;
   if(!dirty&&readOk&&lastReadAt!==null&&Date.now()-lastReadAt>=0&&Date.now()-lastReadAt<Math.min(15000,fallbackMs)&&(expiry===null||expiry>Date.now())){schedule();return;}
   if(running&&!dirty)return;
   void run();
  }
  function start(){
   if(active)return;active=true;doc.addEventListener("visibilitychange",visibility);
   global.addEventListener?.("pageshow",visibility);
   try{channel=typeof global.BroadcastChannel==="function"?new global.BroadcastChannel("mennica-auth-invalidate-v1"):null;
    if(channel)channel.onmessage=({data})=>{if(data==="invalidate")invalidate();};
   }catch{channel=null;}
   if(global.OSRS_R104_AUTH_START_ENABLED===true&&!available&&!doc.hidden){initialTimer=global.setTimeout(()=>{initialTimer=null;invalidate();},150);}else invalidate();
  }
  function stop(){active=false;pending=false;dirty=true;clearInitial();clear();channel?.close();channel=null;doc.removeEventListener("visibilitychange",visibility);global.removeEventListener?.("pageshow",visibility);}
  function setAvailable(value){value=value===true;if(value===available)return;available=value;if(value)invalidate();else schedule();}
  function sessionChanged(){try{channel?.postMessage("invalidate");}catch{}invalidate();}
  return Object.freeze({start,stop,setAvailable,invalidate,sessionChanged});
 }
 global.OSRS_ADMIN_STATUS=Object.freeze({fetchStatus,invalidate,createHiddenPausedPoller,createEventPoller});
})(window);
