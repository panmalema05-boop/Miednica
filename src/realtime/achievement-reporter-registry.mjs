import { sha256 } from "../auth.mjs";

// Opt-in, single configured clan, on the existing plugin-notification Durable Object.
// Registrations live in hibernation-safe attachments, not in D1 or DO storage.
export const ACHIEVEMENT_REGISTRY_TAG = "achievement-registry-v1";
export const MAX_ACHIEVEMENT_REPORTERS = 500;
const ID = /^[a-f0-9]{32}$/;
const TOKEN = /^[A-Za-z0-9_-]{40,60}$/;
const CLIENT = /^[A-Za-z0-9_-]{12,80}$/;
const normalizeClan = value => typeof value === "string" && value.length <= 40
  ? value.replace(/_/g," ").replace(/\s+/g," ").trim().toLowerCase() : "";
export function achievementRegistryEnabled(env) {
  return env?.ACHIEVEMENT_REPORTER_REGISTRY_ENABLED === "true"
    && env?.PLUGIN_EVENTS_WS_ENABLED === "true" && env?.REALTIME_ENABLED === "true"
    && !!normalizeClan(env?.ACHIEVEMENT_REPORTER_CLAN)
    && typeof env?.ACHIEVEMENT_REPORTER_REGISTRY_EPOCH === "string"
    && /^[A-Za-z0-9_-]{1,32}$/.test(env.ACHIEVEMENT_REPORTER_REGISTRY_EPOCH);
}

export function parseAchievementRegistryMessage(raw) {
  if (typeof raw !== "string" || raw.length > 256) return null;
  try {
    const m = JSON.parse(raw);
    if (!m || Array.isArray(m) || m.version !== 1) return null;
    const keys = Object.keys(m).sort().join(",");
    if (m.type === "achievement-register" && (keys === "clan,token,type,version" || (keys === "clan,messageAck,token,type,version" && m.messageAck === true))
      && typeof m.token === "string" && TOKEN.test(m.token) && normalizeClan(m.clan)) return m;
    if (m.type === "achievement-unregister" && keys === "type,version") return m;
  } catch {}
  return null;
}

// Cross-language selection reference: SHA-256 of exact lowercase hex event key,
// colon, and opaque reporter id; sort the digest descending, id ascending on ties.
// Plugins compute this locally; no selection/query per event reaches the server.
export async function rankAchievementReporters(eventKey, members) {
  if (typeof eventKey !== "string" || !/^[a-f0-9]{64}$/.test(eventKey)
    || !Array.isArray(members) || members.length > MAX_ACHIEVEMENT_REPORTERS
    || members.some(id => typeof id !== "string" || !ID.test(id))
    || new Set(members).size !== members.length) throw Error("Invalid reporter roster");
  const ranked = await Promise.all(members.map(async id => ({ id, score: await sha256(eventKey + ":" + id) })));
  return ranked.sort((a,b) => a.score === b.score
    ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    : (a.score > b.score ? -1 : 1)).map(x => x.id);
}

export class AchievementReporterRegistry {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.deliveredAcks = new WeakMap(); this.deliveredRosters = new WeakMap(); }
  attachment(socket) { try { return socket.deserializeAttachment?.() || null; } catch { return null; } }
  sockets() { return this.ctx.getWebSockets(ACHIEVEMENT_REGISTRY_TAG); }
  current(a) { return a?.achievementRegistry === true && a.achievementEpoch === this.env.ACHIEVEMENT_REPORTER_REGISTRY_EPOCH; }
  members() {
    return this.sockets().map(socket => ({ socket, a: this.attachment(socket) })).filter(({socket,a}) =>
      this.current(a) && ID.test(a.achievementReporter?.id || "")
      && (socket.readyState === undefined || socket.readyState === 1));
  }
  send(socket, payload) {
    try { socket.send(JSON.stringify({version:1,...payload})); return true; }
    catch { this.forget(socket); try { socket.close(1011,"Delivery failed"); } catch {} return false; }
  }
  forget(socket) {
    const a = this.attachment(socket);
    if (!a?.achievementRegistry) return false;
    this.deliveredAcks.delete(socket);
    this.deliveredRosters.delete(socket);
    const changed = !!a.achievementReporter;
    if (changed || a.achievementPending) {
      // Read the latest attachment; do not overwrite radio/party session fields.
      try { socket.serializeAttachment({...a,achievementReporter:null,achievementPending:null}); } catch {}
    }
    return changed;
  }
  broadcast() {
    if (!achievementRegistryEnabled(this.env)) return;
    // Membership changes only, no periodic writes/heartbeats. Compact opaque ids;
    // old/anonymous/unregistered sockets never receive membership information.
    // Send failures are removed and repaired in the same synchronous cycle.
    for (let attempt=0; attempt<3; attempt++) {
      const entries=this.members(), ids=entries.map(e=>e.a.achievementReporter.id).sort();
      let failed=false;
      const rosterSignature=ids.join(",");
      for (const {socket,a} of entries) {
        const commitAck=this.env.ACHIEVEMENT_COMMIT_ACK_ENABLED==="true";
        const messageAck=commitAck && a.achievementReporter.messageAck===true && this.env.ACHIEVEMENT_MESSAGE_DEDUP_ENABLED==="true" && this.env.ACHIEVEMENT_MESSAGE_ACK_ENABLED==="true";
        const signature=(commitAck?"1:":"0:")+(messageAck?"1:":"0:")+a.achievementReporter.id+":"+rosterSignature;
        if(this.deliveredRosters.get(socket)===signature) continue;
        if (!this.send(socket,{type:"achievement-roster",self:a.achievementReporter.id,members:ids,...(commitAck?{commitAck:true}:{}),...(messageAck?{messageAck:true}:{})})) failed=true;
        else this.deliveredRosters.set(socket,signature);
      }
      if (!failed) return;
    }
  }
  // Separate capability: never interpret a message hash as a legacy event key.
  messageCommitted(messageKey, owner, createdAt) {
    if (!achievementRegistryEnabled(this.env)
      || this.env.ACHIEVEMENT_COMMIT_ACK_ENABLED !== "true"
      || this.env.ACHIEVEMENT_MESSAGE_DEDUP_ENABLED !== "true"
      || this.env.ACHIEVEMENT_MESSAGE_ACK_ENABLED !== "true"
      || typeof messageKey !== "string" || !/^[a-f0-9]{64}$/.test(messageKey)
      || typeof owner !== "string" || !/^[a-f0-9]{64}$/.test(owner)
      || !Number.isSafeInteger(createdAt)) return false;
    const age=Date.now()-createdAt;
    if(age<0 || age>=5000) return false;
    const entries=this.members();
    if(!entries.some(e=>e.a.achievementReporter.owner===owner)) return false;
    let failed=false;
    for(const {socket,a} of entries) {
      if(a.achievementReporter.messageAck!==true) continue;
      if(!this.send(socket,{type:"achievement-message-committed",messageKey,remainingMs:5000-age})) failed=true;
    }
    if(failed)this.broadcast();
    return true;
  }
  committed(eventKey,owner) {
    if (!achievementRegistryEnabled(this.env) || this.env.ACHIEVEMENT_COMMIT_ACK_ENABLED !== "true"
      || typeof eventKey !== "string" || !/^[a-f0-9]{64}$/.test(eventKey)
      || typeof owner !== "string" || !/^[a-f0-9]{64}$/.test(owner)) return false;
    const entries=this.members();
    // Require a registered sender; legacy submissions remain compatible but do not publish ACKs.
    if (!entries.some(e=>e.a.achievementReporter.owner===owner)) return false;
    let failed=false;
    const now=Date.now();
    for (const {socket,a} of entries) {
      // Only suppress a recently delivered exact ACK for the same socket identity.
      // Reconnect, hibernation or cache eviction safely restores normal delivery.
      let cache=this.deliveredAcks.get(socket);
      if (!cache || cache.id!==a.achievementReporter.id) {
        cache={id:a.achievementReporter.id,keys:new Map()};
        this.deliveredAcks.set(socket,cache);
      }
      for (const [key,until] of cache.keys) if(until<=now) cache.keys.delete(key);
      if(cache.keys.has(eventKey)) continue;
      if (!this.send(socket,{type:"achievement-committed",eventKey})) failed=true;
      else {
        if(cache.keys.size>=64) cache.keys.delete(cache.keys.keys().next().value);
        cache.keys.set(eventKey,now+1000);
      }
    }
    if(failed)this.broadcast();
    return true;
  }
  disconnect(socket) {
    if (this.forget(socket)) this.broadcast();
  }
  invalidate(owner, clientId, keepOwner) {
    // Internal pairing mutation only. Clear in-flight registrations on a pairing
    // change, so a response read immediately before revocation cannot resurrect it.
    if (!achievementRegistryEnabled(this.env)) return 0;
    let changed=false, count=0;
    for (const socket of this.sockets()) {
      const a=this.attachment(socket), r=a?.achievementReporter;
      const remove=r && ((owner && r.owner===owner) ||
        (clientId && r.clientId===clientId && r.owner!==keepOwner));
      if (!a?.achievementRegistry || (!remove && !a.achievementPending)) continue;
      if (remove) {
        changed=this.forget(socket)||changed; count++;
        this.send(socket,{type:"achievement-registry-disabled"});
      } else {
        socket.serializeAttachment({...a,achievementPending:null});
        if (!r) this.send(socket,{type:"achievement-registry-disabled"});
      }
    }
    if (changed) this.broadcast();
    return count;
  }
  async handle(socket, m) {
    const a=this.attachment(socket);
    if (!a?.achievementRegistry) return;
    if (m.type==="achievement-unregister") {
      const changed=this.forget(socket);
      this.send(socket,{type:"achievement-registry-disabled"});
      if(changed) this.broadcast();
      return;
    }
    if (!achievementRegistryEnabled(this.env) || !this.current(a) ||
      normalizeClan(m.clan)!==normalizeClan(this.env.ACHIEVEMENT_REPORTER_CLAN)) {
      const changed=this.forget(socket);
      this.send(socket,{type:"achievement-registry-disabled"});
      if(changed) this.broadcast();
      return;
    }
    // A changed identity must unregister first. Registration is event-driven,
    // with a per-socket cooldown, not a periodic D1 authentication loop.
    if (a.achievementReporter || a.achievementPending) return;
    const now=Date.now();
    if (a.achievementRegisterAt && now-a.achievementRegisterAt<5000) return;
    const nonce=crypto.randomUUID().replace(/-/g,"");
    socket.serializeAttachment({...a,achievementRegisterAt:now,achievementPending:nonce});
    try {
      const owner=await sha256(m.token);
      const pairing=await this.env.DB.prepare(
        "SELECT client_id FROM radio_plugin_pairings WHERE token_hash = ? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=radio_plugin_pairings.token_hash)"
      ).bind(owner).first();
      const latest=this.attachment(socket);
      if (latest?.achievementPending!==nonce) return;
      if (!achievementRegistryEnabled(this.env) || !this.current(latest) || !pairing || !CLIENT.test(pairing.client_id || "")
        || (socket.readyState!==undefined && socket.readyState!==1)) throw Error("Registration rejected");
      const entries=this.members();
      // Do not let two sockets fight for the same paired identity. A reconnect
      // can retry after the previous socket leaves, using ordinary HTTPS meanwhile.
      if(entries.some(e=>e.a.achievementReporter.owner===owner || e.a.achievementReporter.clientId===pairing.client_id))
        throw Error("Identity already registered");
      if(entries.length>=MAX_ACHIEVEMENT_REPORTERS) throw Error("Registry capacity");
      let id=crypto.randomUUID().replace(/-/g,"");
      while(entries.some(e=>e.a.achievementReporter.id===id)) id=crypto.randomUUID().replace(/-/g,"");
      // Preserve current socket capabilities populated while D1 was awaited.
      const current=this.attachment(socket);
      if(current?.achievementPending!==nonce) return;
      socket.serializeAttachment({...current,achievementPending:null,
        achievementReporter:{id,owner,clientId:pairing.client_id,messageAck:m.messageAck===true}});
      this.broadcast();
    } catch {
      const latest=this.attachment(socket);
      if(latest?.achievementPending===nonce) {
        socket.serializeAttachment({...latest,achievementPending:null});
        this.send(socket,{type:"achievement-registry-disabled"});
      }
    }
  }
}
