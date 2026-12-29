// Opt-in only: no connection until start() is explicitly called.
(function(global){
  "use strict";
  const topics = new Set(["radio","chat","header-announcements","boss-week","discord-events"]);
  function validTelemetryLease(m){
    return !!m&&Object.keys(m).length===5&&m.version===1&&m.type==="telemetry-lease"&&typeof m.videoId==="string"&&/^[A-Za-z0-9_-]{11}$/.test(m.videoId)&&Number.isSafeInteger(m.startedAt)&&m.startedAt>0&&Number.isSafeInteger(m.expiresAt)&&m.expiresAt>m.startedAt;
  }
  function createClient({onInvalidate=()=>{},onAvailability=()=>{},onTelemetryLease=()=>{},onAuthAvailability=()=>{},onAuthInvalidate=()=>{},radioOnly=false}={}){
    let socket=null,timer=null,connectTimer=null,active=false,attempt=0,available=false,presenceReady=false,alarmSupported=false,presencePending=null,presenceSequence=0,authAvailable=false;
    function reportAuth(value){if(authAvailable===value)return;authAvailable=value;try{onAuthAvailability(value);}catch{}}
    function settlePresence(value=null){if(!presencePending)return;const p=presencePending;presencePending=null;global.clearTimeout(p.timer);p.resolve(value);}
    function clearPresence(){presenceReady=false;alarmSupported=false;settlePresence();}
    function report(value){
      if(available===value)return;
      available=value;
      if(!value){clearPresence();reportAuth(false);}
      try{onAvailability(value);}catch{}
    }
    function retry(){
      if(!active||timer!==null)return;
      const delay=Math.min(30000,1000*2**Math.min(attempt++,5));
      timer=global.setTimeout(()=>{timer=null;connect();},delay*(0.8+Math.random()*0.2));
    }
    function clearConnectTimer(){if(connectTimer!==null){global.clearTimeout(connectTimer);connectTimer=null;}}
    function connect(){
      if(!active||socket)return;
      try{
        const url=new URL("/api/realtime",global.location.href);
        url.protocol=url.protocol==="https:"?"wss:":"ws:";
        if(radioOnly===true)url.searchParams.set("scope","radio");
        url.searchParams.set("mutationIds","1");
        const current=new global.WebSocket(url.href);
        socket=current;
        connectTimer=global.setTimeout(()=>{if(socket!==current)return;connectTimer=null;socket=null;try{current.close();}catch{}report(false);retry();},10000);
        current.onopen=()=>{
          if(socket!==current||!active)return;
          clearConnectTimer();
          report(true);
          // Reconcile changes missed while disconnected.
          for(const topic of topics){if(radioOnly===true&&topic!=="radio")continue;try{onInvalidate(topic);}catch{}}
        };
        current.onmessage=event=>{
          if(socket!==current||!active||typeof event.data!=="string"||event.data.length>256)return;
          try{
            const m=JSON.parse(event.data);
            if(m&&m.version===1&&m.type==="invalidate"&&topics.has(m.topic)&&(Object.keys(m).length===3||(m.topic==="radio"&&Object.keys(m).length===4&&typeof m.mutationId==="string"&&/^[a-f0-9]{32}$/.test(m.mutationId)))){
              attempt=0;
              if(radioOnly!==true||m.topic==="radio")onInvalidate(m.topic,m.mutationId);
            }else if(validTelemetryLease(m)){onTelemetryLease(m);}
            else if(available&&radioOnly!==true&&m?.version===1&&m.type==="auth-status-ready"&&Object.keys(m).length===2){reportAuth(true);}
            else if(authAvailable&&m?.version===1&&m.type==="auth-status-invalidated"&&Object.keys(m).length===2){onAuthInvalidate();}
            else if(m?.version===1&&m.type==="presence-ready"&&available&&(Object.keys(m).length===2||(Object.keys(m).length===3&&m.alarmSupported===true))){presenceReady=true;alarmSupported=m.alarmSupported===true;}
            else if(m?.version===1&&m.type==="presence-ack"&&presencePending?.id===m.requestId){
              settlePresence(m.success===true&&Number.isSafeInteger(m.count)&&m.count>=0?{success:true,count:m.count}:null);
            }
          }catch{}
        };
        current.onclose=()=>{
          if(socket!==current)return;
          clearConnectTimer();socket=null;report(false);retry();
        };
        current.onerror=()=>{if(socket===current){clearConnectTimer();socket=null;try{current.close();}catch{}report(false);retry();}};
      }catch{report(false);retry();}
    }
    return {
      start(){if(active)return;active=true;attempt=0;connect();},
      stop(){active=false;clearConnectTimer();if(timer!==null){global.clearTimeout(timer);timer=null;}
        const old=socket;socket=null;report(false);if(old){try{old.close();}catch{}}},
      isAvailable(){return available;},
      isPresenceAlarmSupported(){return available&&presenceReady&&alarmSupported;},
      refreshPresence(clientId){
        if(!available||!presenceReady||!socket||presencePending||typeof clientId!=="string"||!/^[a-zA-Z0-9_-]{12,80}$/.test(clientId))return Promise.resolve(null);
        return new Promise(resolve=>{
          const id=++presenceSequence;
          const pending={id,resolve,timer:global.setTimeout(()=>{if(presencePending===pending)settlePresence();},3000)};
          presencePending=pending;
          try{socket.send(JSON.stringify({version:1,type:"presence-refresh",requestId:id,clientId}));}catch{settlePresence();}
        });
      }
    };
  }
  global.OSRS_REALTIME=Object.freeze({createClient,validTelemetryLease});
})(window);

