import { handleRadioPairing } from "./radio-pairing.mjs";
import { handleRadioTelemetry } from "./radio-telemetry.mjs";
import { handleRadioSkip } from "./radio-skip.mjs";

// Compose the existing authoritative handlers locally, never via an HTTP fetch.
// No cache, no voting, no cross-token sharing.
export async function handlePluginSnapshot(request, env, url, ensureRadioBanTables, ctx, handlers = {
  status: handleRadioPairing, track: handleRadioTelemetry, skip: handleRadioSkip
}) {
  if (url.pathname !== "/api/radio/plugin/snapshot" || request.method !== "POST") return null;
  const reply = (value, status = 200) => Response.json(value, {status, headers: {"Cache-Control":"no-store"}});
  if (env.RADIO_PLUGIN_SNAPSHOT_ENABLED !== "true") return reply({error:"Not enabled"}, 404);
  try {
    const b = await request.json();
    if (!b || !/^[A-Za-z0-9_-]{40,60}$/.test(b.token || "") ||
        !["status","track","skip"].every(k => typeof b[k] === "boolean") ||
        !(b.status || b.track || b.skip) ||
        (b.skip && (!/^[A-Za-z0-9_-]{11}$/.test(b.videoId || "") || !Number.isSafeInteger(b.startedAt) || b.startedAt <= 0))) {
      return reply({error:"Invalid snapshot request"}, 400);
    }
    const invoke = async (handler, path, body, ...args) => {
      const u = new URL(path, url.origin);
      const req = new Request(u, body ? {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)} : {});
      const res = await handler(req, env, u, ...args);
      if (!res?.ok) throw new Error("Snapshot component failed");
      return res.json();
    };
    const out = {version:1};
    if (b.status) out.status = await invoke(handlers.status, "/api/radio/plugin/status", {token:b.token, nick:b.nick});
    if (b.track) out.track = await invoke(handlers.track, "/api/radio/plugin/current-track", null, ctx);
    if (b.skip) out.skip = out.status && !out.status.paired
      ? {active:false,votes:0,listeners:0,voted:false}
      : await invoke(handlers.skip, "/api/radio/plugin/skip-status", {token:b.token, videoId:b.videoId,startedAt:b.startedAt}, ensureRadioBanTables,ctx);
    return reply(out);
  } catch {
    return reply({error:"Snapshot unavailable"}, 503);
  }
}
