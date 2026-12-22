// Opt-in scheduler; existing panels retain their timers until explicitly migrated.
(function(global){
  "use strict";
  function create({refresh, fallbackMs, healthyMs, healthySpreadMs=0,retryOnError=false,invalidationBatchMs=0,errorBackoffMaxMs=fallbackMs,onRead=()=>{}}){
    if(typeof refresh!=="function" || !Number.isFinite(fallbackMs) ||
      !Number.isFinite(healthyMs) || fallbackMs<1000 || healthyMs<fallbackMs ||
      !Number.isSafeInteger(errorBackoffMaxMs)||errorBackoffMaxMs<fallbackMs||errorBackoffMaxMs>60000||
      !Number.isSafeInteger(invalidationBatchMs)||invalidationBatchMs<0||invalidationBatchMs>1000||
      !Number.isSafeInteger(healthySpreadMs) || healthySpreadMs<0 || healthySpreadMs>healthyMs-fallbackMs)
      throw new TypeError("Invalid polling configuration");
    let active=false, available=false, timer=null, running=false, pending=false, spreadNext=false,failed=false,batchTimer=null,errorStreak=0;
    function clear(){if(timer!==null){global.clearTimeout(timer);timer=null;}}
    function schedule(){
      clear();
      if(!active||running)return;
      // Rephase only after starting a healthy session or a push invalidation.
      // Earlier, never later, than the original freshness deadline; stable
      // periodic intervals and disconnected fallback are unchanged.
      const healthy=available&&!(retryOnError&&failed);
      const spread=healthy&&spreadNext&&healthySpreadMs?Math.floor(Math.random()*(healthySpreadMs+1)):0;
      spreadNext=false;
      timer=global.setTimeout(()=>{timer=null;void run();},healthy?healthyMs-spread:Math.min(errorBackoffMaxMs,fallbackMs*2**Math.min(errorStreak,10)));
    }
    async function run(reason='periodic'){
      if(!active)return;
      if(running){pending=true;return;}
      clear();running=true;
      try{onRead(reason);}catch{}
      try{failed=(await refresh())===false;}catch{failed=true;}finally{
        running=false;
        errorStreak=failed?errorStreak+1:0;
        if(active&&pending){pending=false;void run('pending');}
        else schedule();
      }
    }
    return {
      start(){if(active)return;active=true;spreadNext=available;void run('start');},
      stop(){if(batchTimer!==null){global.clearTimeout(batchTimer);batchTimer=null;}active=false;pending=false;spreadNext=false;failed=false;errorStreak=0;clear();},
      invalidate(){if(!active)return;spreadNext=available;if(!available||!invalidationBatchMs){void run('invalidate');return;}if(batchTimer===null)batchTimer=global.setTimeout(()=>{batchTimer=null;void run('invalidate');},invalidationBatchMs);},
      setAvailable(value){
        value=value===true;
        if(value===available)return;
        available=value;
        if(!active)return;
        spreadNext=available;
        if(!available){if(batchTimer!==null){global.clearTimeout(batchTimer);batchTimer=null;}void run('disconnect');}else schedule();
      }
    };
  }
  global.OSRS_REALTIME_POLLING=Object.freeze({create});
})(window);
