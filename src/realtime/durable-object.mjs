import { DurableObject } from "cloudflare:workers";
import { RealtimeHub as HubCore } from "./hub.mjs";
export class RealtimeHub extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.core=new HubCore(ctx,env);}
  alarm(){return this.core.alarm();}
  ensurePresenceAlarm(){return this.core.ensurePresenceAlarm();}
  fetch(request){return this.core.fetch(request);}
  publish(topic){return this.core.publish(topic);}
  publishPluginCoffer(value,updatedAt){return this.core.publishPluginCoffer(value,updatedAt);}
  publishPrivateSession(clientId,hash){return this.core.publishPrivateSession(clientId,hash);}
  publishPluginParty(){return this.core.publishPluginParty();}
  publishPluginEvents(){return this.core.publishPluginEvents();}
  publishAuthStatus(){return this.core.publishAuthStatus();}
  publishTelemetryLease(videoId,startedAt,expiresAt){return this.core.publishTelemetryLease(videoId,startedAt,expiresAt);}
  readRadioPublic(){return this.core.readRadioPublic();}
  webSocketMessage(...args){return this.core.webSocketMessage(...args);}
  webSocketClose(...args){return this.core.webSocketClose(...args);}
  webSocketError(...args){return this.core.webSocketError(...args);}
}
