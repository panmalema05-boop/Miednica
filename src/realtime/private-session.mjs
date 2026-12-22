import { sha256 } from "../auth.mjs";

// Explicit opt-in; no token or private state is broadcast.
export function parsePrivateSessionMessage(raw) {
  if (typeof raw !== "string" || raw.length > 256) return null;
  try {
    const m = JSON.parse(raw);
    if (!m || m.version !== 1 || m.type !== "private-session-auth" ||
        typeof m.token !== "string" || !/^[A-Za-z0-9_-]{40,60}$/.test(m.token)) return null;
    return { token: m.token };
  } catch { return null; }
}

export async function readPrivateSession(db, token, now = Date.now()) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new Error("Invalid token");
  const hash = await sha256(token);
  return readPrivateSessionHash(db, hash, now);
}

export async function readPrivateSessionHash(db, hash, now = Date.now()) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid hash");
  const row = await db.prepare(
    "SELECT p.client_id AS clientId, EXISTS(SELECT 1 FROM radio_listeners l WHERE l.client_id=p.client_id AND l.last_seen>=?) AS active, (SELECT l.last_seen FROM radio_listeners l WHERE l.client_id=p.client_id) AS lastSeen, s.video_id AS videoId, s.started_at AS startedAt FROM radio_plugin_pairings p LEFT JOIN radio_state s ON s.id=1 WHERE p.token_hash=? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=p.token_hash)"
  ).bind(now-45000,hash).first();
  return row ? {clientId:row.clientId,paired:true,active:Number(row.active)===1,activeUntil:Number(row.active)===1?Number(row.lastSeen)+45000:0,videoId:row.videoId||null,startedAt:row.startedAt||null} : {paired:false,active:false};
}
