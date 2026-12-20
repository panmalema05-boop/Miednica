// Opt-in scheduler; existing panels retain their timers until explicitly migrated.
(function(global){
  "use strict";
  function create({refresh, fallbackMs, healthyMs}){
    if(typeof refresh!=="function" || !Number.isFinite(fallbackMs) ||
      !Number.isFinite(healthyMs) || fallbackMs<1000 || healthyMs<fallbackMs)
      throw new TypeError("Invalid polling configuration");
    let active=false, available=false, timer=null, running=false, pending=false;
    function clear(){if(timer!==null){global.clearTimeout(timer);timer=null;}}
    function schedule(){
      clear();
      if(active&&!running)timer=global.setTimeout(()=>{timer=null;void run();},available?healthyMs:fallbackMs);
    }
    async function run(){
      if(!active)return;
      if(running){pending=true;return;}
      clear();running=true;
      try{await refresh();}catch{}finally{
        running=false;
        if(active&&pending){pending=false;void run();}
        else schedule();
      }
    }
    return {
      start(){if(active)return;active=true;void run();},
      stop(){active=false;pending=false;clear();},
      invalidate(){if(active)void run();},
      setAvailable(value){
        value=value===true;
        if(value===available)return;
        available=value;
        if(!active)return;
        if(!available)void run();else schedule();
      }
    };
  }
  global.OSRS_REALTIME_POLLING=Object.freeze({create});
})(window);
