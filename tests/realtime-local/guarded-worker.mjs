// Only used by the disposable local CI profile. Never deploy this entrypoint.
import worker from '../../worker.js';
export { RealtimeHub } from '../../src/realtime/durable-object.mjs';
import { exactListenerCountSchema } from '../../scripts/radio-exact-count-schema.mjs';
import { expiryGuardSchema, expiryGuardRemoveIndex } from '../../scripts/radio-expiry-guard-schema.mjs';
export default {
  async fetch(request,env,ctx){
    if(new URL(request.url).pathname==='/__local-expiry-setup'&&request.method==='POST'){
      await env.DB.batch([...exactListenerCountSchema,...expiryGuardSchema,...expiryGuardRemoveIndex].map(sql=>env.DB.prepare(sql)));
      return new Response('Local guarded schema ready');
    }
    return worker.fetch(request,env,ctx);
  }
};
