import { DurableObject } from "cloudflare:workers";
import { RealtimeHub as HubCore } from "./hub.mjs";
export class RealtimeHub extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.core=new HubCore(ctx,env);}
  fetch(request){return this.core.fetch(request);}
  publish(topic){return this.core.publish(topic);}
  publishAuthStatus(){return this.core.publishAuthStatus();}
  publishTelemetryLease(videoId,startedAt,expiresAt){return this.core.publishTelemetryLease(videoId,startedAt,expiresAt);}
  readRadioPublic(){return this.core.readRadioPublic();}
  webSocketMessage(...args){return this.core.webSocketMessage(...args);}
  webSocketClose(...args){return this.core.webSocketClose(...args);}
  webSocketError(...args){return this.core.webSocketError(...args);}
}
