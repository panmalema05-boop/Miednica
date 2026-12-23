import { DurableObject } from "cloudflare:workers";
import { RealtimeHub as HubCore } from "./hub.mjs";
import { DiagnosticWindow } from "../diagnostics/window.mjs";
export class RealtimeHub extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.core=new HubCore(ctx,env);this.diagnostics=new DiagnosticWindow();this.diagnosticReady=ctx.blockConcurrencyWhile(async()=>{this.diagnostics.current=(await ctx.storage.get("diagnostic-window-v1"))??null;});this.diagnosticStorage=ctx.storage;this.diagnosticTimer=null;this.diagnosticDirty=false;}
  async flushDiagnostics(){if(this.diagnosticTimer!==null){clearTimeout(this.diagnosticTimer);this.diagnosticTimer=null;}if(!this.diagnosticDirty)return;this.diagnosticDirty=false;try{await this.diagnosticStorage.put("diagnostic-window-v1",structuredClone(this.diagnostics.current));}catch(e){this.diagnosticDirty=true;throw e;}}
  async diagnosticStart(minutes){await this.diagnosticReady;const result=this.diagnostics.start(minutes);this.diagnosticDirty=true;await this.flushDiagnostics();return result;}
  async diagnosticStop(){await this.diagnosticReady;const result=this.diagnostics.stop();if(result){this.diagnosticDirty=true;await this.flushDiagnostics();}return result;}
  async diagnosticSnapshot(){await this.diagnosticReady;return this.diagnostics.snapshot();}
  async diagnosticRecord(label,status){await this.diagnosticReady;if(!this.diagnostics.record(label,status))return false;this.diagnosticDirty=true;if(this.diagnosticTimer===null)this.diagnosticTimer=setTimeout(()=>{this.flushDiagnostics().catch(()=>{});},5000);return true;}
  alarm(){return this.core.alarm();}
  ensurePresenceAlarm(){return this.core.ensurePresenceAlarm();}
  fetch(request){return this.core.fetch(request);}
  publish(topic){return this.core.publish(topic);}
  publishPluginCoffer(value,updatedAt){return this.core.publishPluginCoffer(value,updatedAt);}
  publishPluginParty(){return this.core.publishPluginParty();}
  publishPluginEvents(){return this.core.publishPluginEvents();}
  publishAuthStatus(){return this.core.publishAuthStatus();}
  publishTelemetryLease(videoId,startedAt,expiresAt){return this.core.publishTelemetryLease(videoId,startedAt,expiresAt);}
  readRadioPublic(){return this.core.readRadioPublic();}
  webSocketMessage(...args){return this.core.webSocketMessage(...args);}
  webSocketClose(...args){return this.core.webSocketClose(...args);}
  webSocketError(...args){return this.core.webSocketError(...args);}
}
