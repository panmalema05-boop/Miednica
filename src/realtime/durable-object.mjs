import { DurableObject } from "cloudflare:workers";
import { RealtimeHub as HubCore } from "./hub.mjs";
import { DiagnosticWindow } from "../diagnostics/window.mjs";
export class RealtimeHub extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.core=new HubCore(ctx,env);this.diagnostics=new DiagnosticWindow();this.diagnosticReady=null;this.ctx=ctx;this.diagnosticStorage=ctx.storage;this.diagnosticTimer=null;this.diagnosticDirty=false;}
  loadDiagnostics(){return this.diagnosticReady??=this.ctx.blockConcurrencyWhile(async()=>{this.diagnostics.current=(await this.diagnosticStorage.get("diagnostic-window-v1"))??null;});}
  async flushDiagnostics(){if(this.diagnosticTimer!==null){clearTimeout(this.diagnosticTimer);this.diagnosticTimer=null;}if(!this.diagnosticDirty)return;this.diagnosticDirty=false;try{await this.diagnosticStorage.put("diagnostic-window-v1",structuredClone(this.diagnostics.current));this.broadcastDiagnostics();}catch(e){this.diagnosticDirty=true;throw e;}}
  async diagnosticStart(minutes){await this.loadDiagnostics();const result=this.diagnostics.start(minutes);this.diagnosticDirty=true;await this.flushDiagnostics();return result;}
  async diagnosticStop(){await this.loadDiagnostics();const result=this.diagnostics.stop();if(result){this.diagnosticDirty=true;await this.flushDiagnostics();}return result;}
  async diagnosticSnapshot(){await this.loadDiagnostics();return this.diagnostics.snapshot();}
  async diagnosticRecord(label,status,metrics){await this.loadDiagnostics();if(!this.diagnostics.record(label,status,Date.now(),metrics))return false;this.diagnosticDirty=true;if(this.diagnosticTimer===null)this.diagnosticTimer=setTimeout(()=>{this.flushDiagnostics().catch(()=>{});},5000);return true;}
  alarm(){return this.core.alarm();}
  ensurePresenceAlarm(){return this.core.ensurePresenceAlarm();}
  async fetch(request){
    if(new URL(request.url).pathname!=="/diagnostic-connect")return this.core.fetch(request);
    if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")return new Response("Upgrade required",{status:426});
    await this.loadDiagnostics();
    if(this.ctx.getWebSockets("diagnostic-v1").length>=3)return new Response("Capacity",{status:503});
    const pair=new WebSocketPair();this.ctx.acceptWebSocket(pair[1],["diagnostic-v1"]);
    pair[1].serializeAttachment({diagnostic:true,expiresAt:Date.now()+60000});
    pair[1].send(JSON.stringify({type:"diagnostic",data:this.diagnostics.snapshot()}));
    return new Response(null,{status:101,webSocket:pair[0]});
  }
  broadcastDiagnostics(){
    for(const socket of this.ctx.getWebSockets("diagnostic-v1")){
      try{if(Date.now()>=socket.deserializeAttachment().expiresAt){socket.close(1008,"Authorization expired");continue;}socket.send(JSON.stringify({type:"diagnostic",data:this.diagnostics.snapshot()}));}catch{try{socket.close(1011,"Delivery failed");}catch{}}
    }
  }
  publish(topic,mutationId){return this.core.publish(topic,mutationId);}
  publishPluginCoffer(value,updatedAt){return this.core.publishPluginCoffer(value,updatedAt);}
  publishPluginParty(){return this.core.publishPluginParty();}
  publishAchievementAcks(eventKey,owner,messageKey,createdAt){
    const exact=this.core.publishAchievementCommitted(eventKey,owner);
    const message=this.core.publishAchievementMessageCommitted(messageKey,owner,createdAt);
    return {exact,message};
  }
  publishAchievementMessageCommitted(key,owner,createdAt){return this.core.publishAchievementMessageCommitted(key,owner,createdAt);}
  publishAchievementCommitted(eventKey,owner){return this.core.publishAchievementCommitted(eventKey,owner);}
  invalidateAchievementReporters(owner,clientId,keepOwner){return this.core.invalidateAchievementReporters(owner,clientId,keepOwner);}
  publishPluginEvents(){return this.core.publishPluginEvents();}
  publishAuthStatus(){return this.core.publishAuthStatus();}
  publishTelemetryLease(videoId,startedAt,expiresAt){return this.core.publishTelemetryLease(videoId,startedAt,expiresAt);}
  readRadioPublic(){return this.core.readRadioPublic();}
  webSocketMessage(...args){if(args[0].deserializeAttachment?.()?.diagnostic){args[0].close(1008,"Read only");return;}return this.core.webSocketMessage(...args);}
  webSocketClose(...args){if(args[0].deserializeAttachment?.()?.diagnostic)return;return this.core.webSocketClose(...args);}
  webSocketError(...args){if(args[0].deserializeAttachment?.()?.diagnostic)return;return this.core.webSocketError(...args);}
}
