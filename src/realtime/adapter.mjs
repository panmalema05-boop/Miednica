import { achievementRegistryEnabled } from "./achievement-reporter-registry.mjs";
import { createInvalidation, createTelemetryLease } from "./protocol.mjs";

function hub(env) {
  const binding = env?.REALTIME_HUB;
  return binding ? binding.get(binding.idFromName("public-v1")) : null;
}

// Public read-only upgrade. Future route must also enforce site access policy
// and connection rate limits. Origin checks are not authentication.
export async function connectRealtime(request, env) {
  if (request.method !== "GET") return new Response("Method not allowed", {status:405});
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return new Response("WebSocket required", {status:426});
  }
  const url = new URL(request.url);
  if (request.headers.get("Origin") !== url.origin) {
    return new Response("Forbidden", {status:403});
  }
  try {
    // Optional Cloudflare rate-limit binding; mandatory when publicly enabled.
    // Use the edge-provided client IP, never a caller-supplied forwarding header.
    const limiter = env?.REALTIME_CONNECT_LIMITER;
    if (env?.REALTIME_ENABLED === "true" || limiter) {
      const ip = request.headers.get("CF-Connecting-IP");
      if (!limiter || !ip) return new Response("Unavailable", {status:503});
      const result = await limiter.limit({key:ip});
      if (!result.success) return new Response("Too many connections", {
        status:429, headers:{"Retry-After":"60","Cache-Control":"no-store"}
      });
    }
    const target = hub(env);
    if (!target) return new Response("Unavailable", {status:503});
    const internalUrl=new URL("https://realtime.internal/connect");
    if(env.REALTIME_RADIO_SCOPE_ENABLED==="true"&&url.searchParams.get("scope")==="radio")internalUrl.searchParams.set("scope","radio");
    if(url.searchParams.get("mutationIds")==="1")internalUrl.searchParams.set("mutationIds","1");
    return await target.fetch(new Request(internalUrl, {
      headers: {"Upgrade":"websocket"}
    }));
  } catch {
    return new Response("Unavailable", {status:503});
  }
}

// Call only after a successful authoritative write. Never await from the
// critical write path; the caller must register this promise with waitUntil.
export async function notifyRealtime(env, topic, mutationId) {
  try {
    createInvalidation(topic, mutationId);
    const target = hub(env);
    if (!target) return false;
    await target.publish(topic, mutationId);
    return true;
  } catch {
    return false;
  }
}

export async function notifyTelemetryLease(env,videoId,startedAt,expiresAt) {
  try {
    createTelemetryLease(videoId,startedAt,expiresAt);
    const target=hub(env);
    if(!target)return false;
    await target.publishTelemetryLease(videoId,startedAt,expiresAt);
    return true;
  }catch{return false;}
}

export async function coalesceRadioPublic(env){
  if(env?.RADIO_PUBLIC_COALESCE_ENABLED!=="true"||env?.RADIO_SKIP_SCHEMA_READY!=="true"||env?.REALTIME_ENABLED!=="true")return null;
  try{const target=hub(env);return target?await target.readRadioPublic():null;}catch{return null;}
}


// Generic public invalidation only, after a successful session revocation.
export async function notifyAuthStatus(env){
  if(env?.REALTIME_ENABLED!=="true"||env?.AUTH_STATUS_EVENTS_ENABLED!=="true")return false;
  try{const target=hub(env);if(!target)return false;await target.publishAuthStatus();return true;}catch{return false;}
}

// Internal only: arm expiry for HTTP listeners as well as WebSocket listeners.
export async function ensureRadioPresenceAlarm(env){
  if(env?.RADIO_PRESENCE_ALARM_ENABLED!=="true"||env?.REALTIME_ENABLED!=="true")return false;
  try{const target=hub(env);return target?await target.ensurePresenceAlarm():false;}catch{return false;}
}

function pluginHub(env) {
  const b=env?.REALTIME_HUB;
  return b?b.get(b.idFromName("plugin-notifications-v1")):null;
}
export async function connectPluginEvents(request,env) {
  if(env?.PLUGIN_EVENTS_WS_ENABLED!=="true"||env?.REALTIME_ENABLED!=="true")return new Response("Not found",{status:404});
  if(request.method!=="GET")return new Response("Method not allowed",{status:405});
  if(request.headers.get("Upgrade")?.toLowerCase()!=="websocket")return new Response("WebSocket required",{status:426});
  const url=new URL(request.url),origin=request.headers.get("Origin");
  if(origin!==null&&origin!==url.origin)return new Response("Forbidden",{status:403});
  const allowedQueries=["?coffer=1","?party=1","?coffer=1&party=1","?coffer=1&party=1&lease=1","?party=1&lease=1"];
  if(env.PLUGIN_RADIO_WS_ENABLED==="true")allowedQueries.push("?coffer=1&party=1&lease=1&session=1","?coffer=1&party=1&lease=1&session=1&track=1");
  if(achievementRegistryEnabled(env)) {
    const achievementQueries=["?achievements=1", ...allowedQueries.map(q=>q+"&achievements=1")];
    allowedQueries.push(...achievementQueries, ...achievementQueries.map(q=>q+"&achievementMessageAck=1"));
  }
  if(url.search && !allowedQueries.includes(url.search))return new Response("Unexpected query",{status:400});
  try {
    const ip=request.headers.get("CF-Connecting-IP"),limiter=env.REALTIME_CONNECT_LIMITER;
    if(!ip||!limiter)return new Response("Unavailable",{status:503});
    if(!(await limiter.limit({key:"plugin:"+ip})).success)return new Response("Too many connections",{status:429,headers:{"Retry-After":"60"}});
    const target=pluginHub(env);
    return target?await target.fetch(new Request("https://realtime.internal/connect-plugin"+url.search,{headers:{Upgrade:"websocket"}})):new Response("Unavailable",{status:503});
  }catch{return new Response("Unavailable",{status:503});}
}
// Public hint only after durable event insert. No D1 writes or player data here.
export async function notifyPluginEvents(env,ctx) {
  if(env?.PLUGIN_EVENTS_WS_ENABLED!=="true"||env?.REALTIME_ENABLED!=="true")return;
  const publish=async()=>{try{await pluginHub(env)?.publishPluginEvents();}catch{}};
  if(typeof ctx?.waitUntil==="function"){try{ctx.waitUntil(publish());}catch{}}
  else await publish();
}

export async function notifyPluginCoffer(env,value,updatedAt){
  if(env?.PLUGIN_EVENTS_WS_ENABLED!=="true"||env?.REALTIME_ENABLED!=="true")return;
  try{await pluginHub(env)?.publishPluginCoffer(value,updatedAt);}catch{}
}

export async function notifyPluginParty(env){
  if(env?.PLUGIN_EVENTS_WS_ENABLED!=="true"||env?.REALTIME_ENABLED!=="true")return;
  try{await pluginHub(env)?.publishPluginParty();}catch{}
}

// Generic invalidation carries no identity or token across sockets.
export async function notifyPluginRadioSessions(env,owner=null){
  if(env?.PLUGIN_RADIO_WS_ENABLED!=="true"||env?.PLUGIN_EVENTS_WS_ENABLED!=="true"||env?.REALTIME_ENABLED!=="true")return false;
  try{const target=pluginHub(env);if(!target)return false;await target.invalidatePluginRadioSessions(owner);return true;}catch{return false;}
}

 // Internal only, called after successful revoke/re-pair; no D1 lookup here.
export async function invalidateAchievementReporters(env, owner=null, clientId=null, keepOwner=null) {
  if(!achievementRegistryEnabled(env)) return false;
  try {
    const target=pluginHub(env);
    if(!target) return false;
    await target.invalidateAchievementReporters(owner,clientId,keepOwner);
    return true;
  } catch { return false; }
}

// Internal RPC only, after authenticated ingestion confirms a durable row.
export async function notifyAchievementMessageCommitted(env,key,owner,createdAt) {
  if (!achievementRegistryEnabled(env) || env.ACHIEVEMENT_COMMIT_ACK_ENABLED !== "true" || env.ACHIEVEMENT_MESSAGE_DEDUP_ENABLED !== "true" || env.ACHIEVEMENT_MESSAGE_ACK_ENABLED !== "true") return false;
  try { const target=pluginHub(env); return target ? await target.publishAchievementMessageCommitted(key,owner,createdAt) : false; }
  catch { return false; }
}

export async function notifyAchievementCommitted(env,eventKey,owner) {
  if (!achievementRegistryEnabled(env) || env.ACHIEVEMENT_COMMIT_ACK_ENABLED !== "true") return false;
  try { const target=pluginHub(env); return target ? await target.publishAchievementCommitted(eventKey,owner) : false; }
  catch { return false; }
}

// Combined RPC; older DO implementations retain the independent fallback.
export async function notifyAchievementAcks(env,eventKey,owner,messageKey,createdAt) {
  if (!achievementRegistryEnabled(env) || env.ACHIEVEMENT_COMMIT_ACK_ENABLED !== "true") return false;
  if (env.ACHIEVEMENT_MESSAGE_DEDUP_ENABLED !== "true" || env.ACHIEVEMENT_MESSAGE_ACK_ENABLED !== "true" || !messageKey) return notifyAchievementCommitted(env,eventKey,owner);
  try { const target=pluginHub(env); if(target) return await target.publishAchievementAcks(eventKey,owner,messageKey,createdAt); } catch {}
  await notifyAchievementCommitted(env,eventKey,owner);
  return notifyAchievementMessageCommitted(env,messageKey,owner,createdAt);
}
