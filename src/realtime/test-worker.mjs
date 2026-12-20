import { connectRealtime, notifyRealtime } from "./adapter.mjs";
export { RealtimeHub } from "./durable-object.mjs";
// Local integration harness only. Never deploy this worker.
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname==="/api/realtime")return connectRealtime(request,env);
    if(url.pathname==="/__test/publish" && request.method==="POST" && ["127.0.0.1","localhost"].includes(url.hostname)){
      const ok=await notifyRealtime(env,url.searchParams.get("topic"));
      return new Response(null,{status:ok?204:400});
    }
    return new Response("Not found",{status:404});
  }
};
