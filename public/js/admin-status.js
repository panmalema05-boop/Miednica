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
 global.OSRS_ADMIN_STATUS=Object.freeze({fetchStatus,invalidate});
})(window);
