import { AchievementReporterRegistry, ACHIEVEMENT_REGISTRY_TAG, achievementRegistryEnabled, parseAchievementRegistryMessage } from "./achievement-reporter-registry.mjs";
import { readPluginSkipByHash } from "../routes/radio-skip.mjs";
import { parsePluginRadioMessage } from "./plugin-radio-protocol.mjs";
import { createSharedPluginTrackRead, readPluginRadioSession, readPluginRadioTrack } from "./plugin-radio-read.mjs";
import { sha256 } from "../auth.mjs";
import { renewPartyLease } from "../storage/party-lease.mjs";
import { createInvalidation, createTelemetryLease, parsePresenceRefresh } from "./protocol.mjs";
import { handleRadioListeners } from "../routes/radio-listeners.mjs";
import { readPublicRadioSnapshot } from "../storage/radio-public-read.mjs";

// Versioned, non-sensitive hibernation tags. Older sockets have no tags.
const SCOPE_TAG = "scope-v1";
const ALL_TOPICS_TAG = "scope-all-v1";

// Internal binding only. Do not expose fetch directly to public routing.
// A future Worker adapter must authenticate/validate upgrades and authorize publishing.
export class RealtimeHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.publicRead = null;
    this.pluginRadioPending = new WeakMap();
    this.achievementRegistry = new AchievementReporterRegistry(ctx,env);
    this.sharedPluginTrackRead=createSharedPluginTrackRead(()=>readPluginRadioTrack(this.env,this.ctx));
    const configured = Number(env?.REALTIME_MAX_CONNECTIONS ?? 500);
    this.maxConnections = Number.isSafeInteger(configured) && configured > 0 && configured <= 5000 ? configured : 500;
  }
  async fetch(request) {
    const url = new URL(request.url), path = url.pathname;
    if ((path !== "/connect" && path !== "/connect-plugin") || request.method !== "GET") {
      return new Response("Not found", { status: 404 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }
    // Count accepted sockets, including hibernating connections.
    // Reject before allocating another pair; clients retain HTTP fallback.
    if (this.ctx.getWebSockets().length >= this.maxConnections) {
      return new Response("Realtime capacity reached", {
        status: 503, headers: { "Retry-After": "30", "Cache-Control": "no-store" }
      });
    }
    if(path==="/connect-plugin"&&this.env?.PLUGIN_EVENTS_WS_ENABLED!=="true")return new Response("Not found",{status:404});
    const pair = new WebSocketPair();
    if(path==="/connect-plugin"){
      const coffer=url.searchParams.get("coffer")==="1";
      const party=url.searchParams.get("party")==="1";
      const lease=party&&url.searchParams.get("lease")==="1";
      const radioSession=this.env?.PLUGIN_RADIO_WS_ENABLED==="true"&&url.searchParams.get("session")==="1";
      const radioTrack=radioSession&&url.searchParams.get("track")==="1";
      const achievements=achievementRegistryEnabled(this.env)&&url.searchParams.get("achievements")==="1";
      this.ctx.acceptWebSocket(pair[1],["plugin-events-v1",...(achievements?[ACHIEVEMENT_REGISTRY_TAG]:[]),...(coffer?["plugin-coffer-v1"]:[]),...(party?["plugin-party-v1"]:[]),...(lease?["plugin-party-lease-v1"]:[])]);
      pair[1].serializeAttachment({pluginOnly:true,partyLease:lease&&this.env?.PLUGIN_PARTY_LEASE_ENABLED==="true",partyOwner:null,partyLastAt:0,radioSession,radioTrack,radioSessionAt:0,radioTrackAt:0,...(achievements?{achievementRegistry:true,achievementEpoch:this.env.ACHIEVEMENT_REPORTER_REGISTRY_EPOCH}:{})});
      pair[1].send(JSON.stringify({version:1,type:"plugin-events-ready"}));
      if(coffer)pair[1].send(JSON.stringify({version:1,type:"plugin-coffer-ready"}));
      if(party)pair[1].send(JSON.stringify({version:1,type:"plugin-party-ready"}));
      if(lease&&this.env?.PLUGIN_PARTY_LEASE_ENABLED==="true")pair[1].send(JSON.stringify({version:1,type:"plugin-party-lease-ready"}));
      if(radioSession)pair[1].send(JSON.stringify({version:1,type:"private-session-ready"}));
      if(radioTrack)pair[1].send(JSON.stringify({version:1,type:"plugin-track-ready"}));
      if(achievements)pair[1].send(JSON.stringify({version:1,type:"achievement-registry-ready",...(url.searchParams.get("achievementMessageAck")==="1"?{messageAck:true}:{})}));
      return new Response(null,{status:101,webSocket:pair[0]});
    }
    const presence=this.presenceEnabled();
    const radioOnly=this.env?.REALTIME_RADIO_SCOPE_ENABLED==="true"&&url.searchParams.get("scope")==="radio";
    if(this.env?.REALTIME_SCOPE_TAGS_ENABLED==="true"&&this.env?.REALTIME_RADIO_SCOPE_ENABLED==="true"){
      this.ctx.acceptWebSocket(pair[1],radioOnly?[SCOPE_TAG]:[SCOPE_TAG,ALL_TOPICS_TAG]);
    }else this.ctx.acceptWebSocket(pair[1]);
    const mutationIds=url.searchParams.get("mutationIds")==="1";
    if(presence||radioOnly||mutationIds)pair[1].serializeAttachment({presence,lastAt:0,clientId:null,...(radioOnly?{radioOnly:true}:{}),...(mutationIds?{mutationIds:true}:{})});
    if(presence){
      pair[1].send(JSON.stringify({version:1,type:"presence-ready",...(this.presenceAlarmEnabled()?{alarmSupported:true}:{})}));
    }
    if(this.env?.AUTH_STATUS_EVENTS_ENABLED==="true"&&!radioOnly)pair[1].send(JSON.stringify({version:1,type:"auth-status-ready"}));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  // Internal RPC only; clients cannot publish through a socket.
  publish(topic, mutationId) {
    if(topic==="radio")this.publicRead=null;
    return this.broadcast(createInvalidation(topic),topic,topic==="radio"&&mutationId?createInvalidation(topic,mutationId):null);
  }
  invalidatePluginRadioSessions(owner=null){
    if(this.env?.PLUGIN_RADIO_WS_ENABLED!=="true")return 0;
    let count=0;
    for(const socket of this.ctx.getWebSockets("plugin-events-v1")){
      try{
        const a=socket.deserializeAttachment();
        if(!a?.radioSession)continue;
        if(owner&&a.radioOwner!==owner&&a.radioPendingOwner!==owner)continue;
        socket.serializeAttachment({...a,radioOwner:null,radioPendingOwner:null,radioRevision:(a.radioRevision||0)+1});
        socket.send(JSON.stringify({version:1,type:"private-session-invalidated"}));count++;
      }catch{}
    }
    return count;
  }
  publishAchievementMessageCommitted(key,owner,createdAt){return this.achievementRegistry.messageCommitted(key,owner,createdAt);}
  publishAchievementCommitted(eventKey,owner){
    return this.achievementRegistry.committed(eventKey,owner);
  }
  invalidateAchievementReporters(owner,clientId,keepOwner){
    return this.achievementRegistry.invalidate(owner,clientId,keepOwner);
  }
  publishPluginEvents(){
    if(this.env?.PLUGIN_EVENTS_WS_ENABLED!=="true")return 0;
    let n=0;
    for(const socket of this.ctx.getWebSockets("plugin-events-v1")){
      try{socket.send(JSON.stringify({version:1,type:"plugin-events-invalidated"}));n++;}catch{try{socket.close(1011,"Delivery failed");}catch{}}
    }
    return n;
  }
  publishPluginCoffer(value,updatedAt){
    if(this.env?.PLUGIN_EVENTS_WS_ENABLED!=="true"||typeof value!=="string"||!value||value.length>40||/[<>\x00-\x1f\x7f]/.test(value)||!Number.isSafeInteger(updatedAt))return 0;
    let n=0;
    for(const socket of this.ctx.getWebSockets("plugin-coffer-v1")){
      try{socket.send(JSON.stringify({version:1,type:"plugin-coffer-value",value,updatedAt}));n++;}catch{try{socket.close(1011,"Delivery failed");}catch{}}
    }
    return n;
  }
  publishPluginParty(){
    if(this.env?.PLUGIN_EVENTS_WS_ENABLED!=="true")return 0;
    let n=0;
    for(const socket of this.ctx.getWebSockets("plugin-party-v1")){
      try{socket.send(JSON.stringify({version:1,type:"plugin-party-invalidated"}));n++;}catch{try{socket.close(1011,"Delivery failed");}catch{}}
    }
    return n;
  }
  publishAuthStatus(){
    if(this.env?.AUTH_STATUS_EVENTS_ENABLED!=="true")return 0;
    return this.broadcast(JSON.stringify({version:1,type:"auth-status-invalidated"}),"auth-status");
  }
  publishTelemetryLease(videoId,startedAt,expiresAt) {
    return this.broadcast(createTelemetryLease(videoId,startedAt,expiresAt),"radio");
  }
  // Called only by the two validated internal RPC methods.
  broadcast(message,topic,extendedMessage=null) {
    let delivered = 0;
    let sockets=this.ctx.getWebSockets();
    let filterAttachments=this.env?.REALTIME_RADIO_SCOPE_ENABLED==="true"&&topic!=="radio";
    if(filterAttachments&&this.env?.REALTIME_SCOPE_TAGS_ENABLED==="true"&&sockets.length){
      try{
        // Only use tag routing when every currently accepted socket was
        // tagged by this version. Mixed or legacy populations use the old
        // attachment path; no in-memory index, timers or migration.
        if(this.ctx.getWebSockets(SCOPE_TAG).length===sockets.length){
          sockets=this.ctx.getWebSockets(ALL_TOPICS_TAG);
          filterAttachments=false;
        }
      }catch{} // Runtime without tag support: preserve legacy routing.
    }
    for (const socket of sockets) {
      try {
        // Old/unscoped sockets still receive all public messages. Missing or
        // unreadable attachments fail open; no timers or persisted topic list.
        let radioOnly=false;
        if(filterAttachments){
          try{radioOnly=socket.deserializeAttachment?.()?.radioOnly===true;}catch{}
        }
        if(radioOnly)continue;
        let supportsMutationIds=false;
        if(extendedMessage){try{supportsMutationIds=socket.deserializeAttachment?.()?.mutationIds===true;}catch{}}
        socket.send(supportsMutationIds?extendedMessage:message);
        delivered++;
      } catch {
        try { socket.close(1011, "Delivery failed"); } catch {}
      }
    }
    return delivered;
  }
  presenceEnabled(){return this.env?.RADIO_PRESENCE_WS_ENABLED==="true"&&this.env?.RADIO_EXACT_COUNT_SCHEMA_READY==="true"&&this.env?.RADIO_HEARTBEAT_SCHEMA_READY==="true";}
  // Coalesce overlapping public reads only. Never persist a snapshot or share
  // private fields. Invalidation detaches any outstanding read for new callers.
  readRadioPublic(){
    if(this.env?.RADIO_PUBLIC_COALESCE_ENABLED!=="true"||this.env?.RADIO_SKIP_SCHEMA_READY!=="true")return null;
    if(this.publicRead)return this.publicRead;
    const pending=readPublicRadioSnapshot(this.env.DB,this.env?.RADIO_PUBLIC_ATOMIC_READY==="true");
    this.publicRead=pending;
    const clear=()=>{if(this.publicRead===pending)this.publicRead=null;};
    pending.then(clear,clear);
    return pending;
  }
  presenceAlarmEnabled(){
    return this.env?.RADIO_PRESENCE_ALARM_ENABLED==="true" && this.presenceEnabled();
  }
  async ensurePresenceAlarm(){
    if(!this.presenceAlarmEnabled())return false;
    if(this.presenceAlarmPending)return this.presenceAlarmPending;
    const storage=this.ctx.storage;
    this.presenceAlarmPending=(async()=>{
      if(await storage.getAlarm()===null)await storage.setAlarm(Date.now()+45001);
      return true;
    })();
    try{return await this.presenceAlarmPending;}
    finally{this.presenceAlarmPending=null;}
  }
  async alarm(){
    if(!this.presenceAlarmEnabled())return;
    const url=new URL("https://realtime.internal/api/radio/listeners");
    const response=await handleRadioListeners(new Request(url,{method:"POST"}),this.env,url,null,{expiryOnly:true,onChange:()=>this.publish("radio")});
    if(!response.ok)throw new Error("Presence expiry failed");
    const data=await response.json();
    if(data?.success!==true||!Number.isSafeInteger(data.count)||data.count<0)throw new Error("Invalid presence expiry response");
    if(data.count>0)await this.ensurePresenceAlarm();
  }
  async webSocketMessage(socket,raw) {
    const plugin=socket.deserializeAttachment?.();
    if(plugin?.pluginOnly===true){
      const achievement=plugin.achievementRegistry?parseAchievementRegistryMessage(raw):null;
      if(achievement)return this.achievementRegistry.handle(socket,achievement);
      const radio=parsePluginRadioMessage(raw);
      if(radio&&this.env?.PLUGIN_RADIO_WS_ENABLED==="true"&&plugin.radioSession)return this.handlePluginRadioMessage(socket,radio,plugin);
      if(!plugin.partyLease||this.env?.PLUGIN_PARTY_LEASE_ENABLED!=="true"){socket.close(1008,"Read-only channel");return;}
      return this.handlePartyLeaseMessage(socket,raw,plugin);
    }
    const m=this.presenceEnabled()?parsePresenceRefresh(raw):null;
    const a=m?socket.deserializeAttachment?.():null;
    if(!m||!a?.presence||(a.clientId&&a.clientId!==m.clientId)){
      socket.close(1008,"Unsupported message");return;
    }
    const now=Date.now();
    // Attachment survives hibernation. Set rate state before the first await.
    if(a.lastAt&&now-a.lastAt<10000){socket.send(JSON.stringify({version:1,type:"presence-ack",requestId:m.requestId,success:false}));return;}
    socket.serializeAttachment({...a,presence:true,lastAt:now,clientId:m.clientId});
    let data=null;
    try{
      const url=new URL("https://realtime.internal/api/radio/listeners");
      const response=await handleRadioListeners(new Request(url,{method:"POST",body:JSON.stringify({clientId:m.clientId,enabled:true})}),this.env,url,null,{refreshOnly:true,onChange:()=>this.publish("radio")});
      if(response.ok)data=await response.json();
      if(data?.success===true&&data.count>0&&this.presenceAlarmEnabled()){
        try{await this.ensurePresenceAlarm();}catch{data=null;}
      }
    }catch{}
    try{socket.send(JSON.stringify({version:1,type:"presence-ack",requestId:m.requestId,success:data?.success===true,...(data?.success===true?{count:data.count}:{})}));}catch{}
  }
  async handlePluginRadioMessage(socket,m,a){
    const session=m.type==="private-session-auth";
    const track=m.type==="plugin-track-read"&&a.radioTrack;
    const skip=m.type==="plugin-skip-read"&&a.radioTrack;
    if(!session&&!track&&!skip)return;
    const key=session?"radioSessionAt":track?"radioTrackAt":"radioSkipAt",now=Date.now();
    const type=session?"private-session-status":track?"plugin-track-state":"plugin-skip-state";
    if(a[key]&&now-a[key]<(session?5000:4000))return;
    const pending=this.pluginRadioPending.get(socket)||new Set();
    if(pending.has(key)||((session||skip)&&(pending.has("radioSessionAt")||pending.has("radioSkipAt"))))return;
    pending.add(key);this.pluginRadioPending.set(socket,pending);
    socket.serializeAttachment({...a,[key]:now,...(session?{radioOwner:null}:{})});
    try{
      let data;
      if(session){
        const hash=await sha256(m.token);
        const before=socket.deserializeAttachment();
        if((before.radioRevision||0)!==(a.radioRevision||0))throw Error("Session invalidated");
        socket.serializeAttachment({...before,radioPendingOwner:hash});
        data=await readPluginRadioSession(this.env,m.token);
        const owner=data.paired?hash:null;
        const latest=socket.deserializeAttachment();
        if((latest.radioRevision||0)!==(a.radioRevision||0))throw Error("Session invalidated");
        socket.serializeAttachment({...latest,radioOwner:owner,radioPendingOwner:null});
      }else if(track)data={track:await this.sharedPluginTrackRead()};
      else{
        if(!a.radioOwner)throw Error("Session required");
        const response=await readPluginSkipByHash(this.env,a.radioOwner,m.videoId,m.startedAt);
        if(!response.ok)throw Error("Skip unavailable");
        data={videoId:m.videoId,startedAt:m.startedAt,status:await response.json()};
      }
      if(!track&&(socket.deserializeAttachment().radioRevision||0)!==(a.radioRevision||0))throw Error("Session invalidated");
      socket.send(JSON.stringify({version:1,type,success:true,...data}));
    }catch{
      try{
        if(session){
          const latest=socket.deserializeAttachment();
          if((latest.radioRevision||0)===(a.radioRevision||0))socket.serializeAttachment({...latest,radioOwner:null,radioPendingOwner:null});
        }
        socket.send(JSON.stringify({version:1,type,success:false}));
      }catch{}
    }
    finally{pending.delete(key);}
  }
  async handlePartyLeaseMessage(socket,raw,a){
    let m;
    try{if(typeof raw!=="string"||raw.length>256)throw Error();m=JSON.parse(raw);if(m.version!==1)throw Error();}catch{socket.close(1008,"Invalid message");return;}
    const now=Date.now();
    if(a.partyLastAt&&now-a.partyLastAt<8000)return;
    socket.serializeAttachment({...a,partyLastAt:now});
    try{
      if(m.type==="party-auth"&&typeof m.token==="string"&&/^[A-Za-z0-9_-]{40,60}$/.test(m.token)&&!a.partyOwner){
        const owner=await sha256(m.token);
        socket.serializeAttachment({...socket.deserializeAttachment(),partyLastAt:now,partyOwner:owner});
        socket.send(JSON.stringify({version:1,type:"party-auth-ack",success:true}));
      }else if(m.type==="party-renew"&&a.partyOwner){
        const lease=await renewPartyLease(this.env.DB,a.partyOwner,m.world,now);
        const success=Boolean(lease);
        if(lease){const payload=JSON.stringify({version:1,type:"plugin-party-lease",...lease});for(const peer of this.ctx.getWebSockets("plugin-party-lease-v1")){try{peer.send(payload);}catch{}}}
        socket.send(JSON.stringify({version:1,type:"party-renew-ack",success}));
      }else socket.close(1008,"Unauthorized message");
    }catch{try{socket.send(JSON.stringify({version:1,type:"party-renew-ack",success:false}));}catch{}}
  }
  webSocketClose(socket, code, reason) {
    try { this.achievementRegistry.disconnect(socket); } catch {}
    try { socket.close(code, reason); } catch {}
  }
  webSocketError(socket) {
    try { this.achievementRegistry.disconnect(socket); } catch {}
    try { socket.close(1011, "Connection error"); } catch {}
  }
}

