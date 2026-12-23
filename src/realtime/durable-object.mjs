import { DurableObject } from "cloudflare:workers";
import { RealtimeHub as HubCore } from "./hub.mjs";
import { DiagnosticWindow } from "../diagnostics/window.mjs";
export class RealtimeHub extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.core=new HubCore(ctx,env);this.diagnostics=new DiagnosticWindow();this.diagnosticReady=ctx.blockConcurrencyWhile(async()=>{this.diagnostics.current=(await ctx.storage.get("diagnostic-window-v1"))??null;});this.diagnosticStorage=ctx.storage;}
  async diagnosticStart(minutes){await this.diagnosticReady;const result=this.diagnostics.start(minutes);await this.diagnosticStorage.put("diagnostic-window-v1",this.diagnostics.current);return result;}
  async diagnosticStop(){await this.diagnosticReady;const result=this.diagnostics.stop();if(result)await this.diagnosticStorage.put("diagnostic-window-v1",this.diagnostics.current);return result;}
  async diagnosticSnapshot(){await this.diagnosticReady;return this.diagnostics.snapshot();}
  async diagnosticRecord(label,status){await this.diagnosticReady;if(!this.diagnostics.record(label,status))return false;await this.diagnosticStorage.put("diagnostic-window-v1",this.diagnostics.current);return true;}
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
