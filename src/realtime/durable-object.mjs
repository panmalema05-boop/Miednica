import { DurableObject } from "cloudflare:workers";
import { RealtimeHub as HubCore } from "./hub.mjs";
import { DiagnosticWindow } from "../diagnostics/window.mjs";
export class RealtimeHub extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.core=new HubCore(ctx,env);this.diagnostics=new DiagnosticWindow();}
  diagnosticStart(minutes){return this.diagnostics.start(minutes);}
  diagnosticStop(){return this.diagnostics.stop();}
  diagnosticSnapshot(){return this.diagnostics.snapshot();}
  diagnosticRecord(label,status){return this.diagnostics.record(label,status);}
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
