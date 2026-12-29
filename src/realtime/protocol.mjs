// Public invalidation messages only. Never serialize request bodies, sessions or D1 rows.
const topics = new Set(["radio", "chat", "header-announcements", "boss-week", "discord-events"]);
export function createInvalidation(topic, mutationId) {
  if (typeof topic !== "string" || !topics.has(topic)) {
    throw new TypeError("Unsupported realtime topic");
  }
  return JSON.stringify({ version: 1, type: "invalidate", topic, ...(topic === "radio" && typeof mutationId === "string" && /^[a-f0-9]{32}$/.test(mutationId) ? {mutationId} : {}) });
}
export function parseInvalidation(raw) {
  if (typeof raw !== "string" || raw.length > 256) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || Array.isArray(value) || typeof value !== "object" ||
        (Object.keys(value).length !== 3 && !(Object.keys(value).length === 4 && value.topic === "radio" && typeof value.mutationId === "string" && /^[a-f0-9]{32}$/.test(value.mutationId))) ||
        value.version !== 1 || value.type !== "invalidate" ||
        !topics.has(value.topic)) return null;
    return { version: 1, type: "invalidate", topic: value.topic, ...(Object.keys(value).length === 4 ? {mutationId:value.mutationId} : {}) };
  } catch {
    return null;
  }
}

// Public hint only: no reporter ID, nick, session, wallet or progress fields.
// A successful D1 write is the sole source; the client cannot publish.
export function createTelemetryLease(videoId,startedAt,expiresAt) {
  if(typeof videoId!=="string"||!/^[A-Za-z0-9_-]{11}$/.test(videoId)||
     !Number.isSafeInteger(startedAt)||startedAt<=0||!Number.isSafeInteger(expiresAt)||expiresAt<=startedAt)
    throw new TypeError("Invalid telemetry lease");
  return JSON.stringify({version:1,type:"telemetry-lease",videoId,startedAt,expiresAt});
}

export function parsePresenceRefresh(raw){
  if(typeof raw!=="string"||raw.length>256)return null;
  try{
    const m=JSON.parse(raw);
    if(!m||Object.keys(m).length!==4||m.version!==1||m.type!=="presence-refresh"||
      !Number.isSafeInteger(m.requestId)||m.requestId<=0||typeof m.clientId!=="string"||!/^[a-zA-Z0-9_-]{12,80}$/.test(m.clientId))return null;
    return m;
  }catch{return null;}
}
