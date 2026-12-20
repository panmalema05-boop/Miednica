import { missingTable, readWithSchemaFallback } from "../storage/schema-read-fallback.mjs";
import { sha256, isAdmin } from "../auth.mjs";

// One canonical, complete snapshot. Any active RuneLite pairing can write it.
// This display-only roster is not proof of game identity.
const REPLY_HEADERS = { "Cache-Control": "no-store" };
const reply = (data, status = 200) => Response.json(data, { status, headers: REPLY_HEADERS });
const tokenPattern = /^[A-Za-z0-9_-]{40,60}$/;
const MAX_MEMBERS = 500, MAX_BYTES = 65536;
const keyOf = name => name.replace(/_/g, " ").replace(/\s+/g, " ").toLowerCase();

async function ensureRoster(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_roster_snapshot (id INTEGER PRIMARY KEY CHECK(id=1), members TEXT NOT NULL, member_count INTEGER NOT NULL)").run();
}

async function ensureSyncTime(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_roster_sync_time (id INTEGER PRIMARY KEY CHECK(id=1), synced_at INTEGER NOT NULL)").run();
}

// Reject a whole malformed/incomplete snapshot, never silently filter rows.
export function normalizeRoster(members) {
  if (!Array.isArray(members) || !members.length || members.length > MAX_MEMBERS) return null;
  const seen = new Set(), result = [];
  let owners = 0;
  for (const row of members) {
    if (!row || typeof row.name !== "string" || typeof row.rank !== "string") return null;
    const name = row.name.replace(/\u00a0/g, " ").trim(), rank = row.rank.trim();
    if (!/^[A-Za-z0-9 _-]{1,12}$/.test(name) || !/[A-Za-z0-9]/.test(name) ||
        !/^[A-Za-z][A-Za-z0-9 '’-]{0,47}$/.test(rank)) return null;
    const key = keyOf(name);
    if (seen.has(key)) return null;
    seen.add(key);
    if (rank.toLowerCase() === "owner") owners++;
    result.push({ name, rank });
  }
  if (owners !== 1) return null;
  return result.sort((a,b) => keyOf(a.name).localeCompare(keyOf(b.name), "en"));
}

async function boundedJson(request) {
  if (!request.body) return null;
  const reader = request.body.getReader(), chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return null; }
  finally { reader.releaseLock(); }
}

// A big fall in member count is more likely a partial list than a real change.
// Retain the last accepted snapshot; compare and update in the same SQL write.
export function minimumRosterSize(previousCount) {
  return Math.max(1, Math.ceil(previousCount * 0.8));
}
const authorized = "EXISTS (SELECT 1 FROM radio_plugin_pairings p WHERE p.token_hash=? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=p.token_hash))";

export async function handleClanRoster(request, env, url) {
  if (url.pathname !== "/api/clan/roster") return null;
  if (!["GET", "POST"].includes(request.method)) return reply({ error: "Method not allowed." }, 405);
  try {
    if (request.method === "GET") {
      const publicRead=url.searchParams.get("admin")!=="1"&&env.PUBLIC_CLAN_READ_FIRST_ENABLED==="true";
      const read=()=>env.DB.prepare("SELECT members FROM clan_roster_snapshot WHERE id=1").first();
      if(!publicRead)await ensureRoster(env);
      const row=publicRead?await readWithSchemaFallback(read,e=>missingTable(e,["clan_roster_snapshot"]),()=>ensureRoster(env)):await read();
      if (url.searchParams.get("admin") === "1") {
        if (!await isAdmin(request, env)) return reply({error:"Unauthorized."},403);
        await ensureSyncTime(env);
        const meta = await env.DB.prepare("SELECT synced_at FROM clan_roster_sync_time WHERE id=1").first();
        if (row) return reply({source:"plugin",members:JSON.parse(row.members),syncedAt:meta?.synced_at??null});
        const fallback = await env.ASSETS.fetch(new Request(new URL("/clan-members.json",url.origin)));
        if (!fallback.ok) return reply({error:"Roster baseline unavailable."},503);
        return reply({source:"fallback",members:await fallback.json(),syncedAt:null});
      }
      // The frontend falls back to the existing public/clan-members.json when empty.
      return row ? reply(JSON.parse(row.members)) : reply({ error: "No synchronized roster yet." }, 404);
    }
    const token = (request.headers.get("Authorization") || "").match(/^Bearer (.+)$/)?.[1];
    if (!token || !tokenPattern.test(token)) return reply({ error: "Unauthorized." }, 401);
    const hash = await sha256(token);
    const grant = await env.DB.prepare("SELECT 1 AS allowed WHERE " + authorized).bind(hash).first();
    if (!grant) return reply({ error: "Active pairing required." }, 403);
    const body = await boundedJson(request);
    const members = normalizeRoster(body?.members);
    if (!members) return reply({ error: "Invalid or incomplete roster." }, 400);
    await ensureRoster(env);
    const previous = await env.DB.prepare("SELECT member_count FROM clan_roster_snapshot WHERE id=1").first();
    let baselineCount = previous?.member_count;
    if (!baselineCount) {
      // The static fallback also protects the first synchronization.
      const fallback = await env.ASSETS.fetch(new Request(new URL("/clan-members.json", url.origin)));
      if (!fallback.ok) return reply({ error: "Roster baseline unavailable." }, 503);
      const baseline = normalizeRoster(await fallback.json());
      if (!baseline) return reply({ error: "Roster baseline invalid." }, 503);
      baselineCount = baseline.length;
    }
    if (members.length < minimumRosterSize(baselineCount)) return reply({ error: "Roster is unexpectedly small; previous list kept." }, 409);
    const payload = JSON.stringify(members);
    await ensureSyncTime(env);
    const [result, recorded] = await env.DB.batch([env.DB.prepare(
      "INSERT INTO clan_roster_snapshot (id,members,member_count) SELECT 1,?,? WHERE " + authorized +
      " ON CONFLICT(id) DO UPDATE SET members=excluded.members,member_count=excluded.member_count" +
      " WHERE excluded.member_count*5>=clan_roster_snapshot.member_count*4 AND clan_roster_snapshot.members<>excluded.members"
    ).bind(payload, members.length, hash),
      env.DB.prepare("INSERT INTO clan_roster_sync_time (id,synced_at) SELECT 1,? WHERE "+authorized+" AND EXISTS (SELECT 1 FROM clan_roster_snapshot WHERE id=1 AND members=?) ON CONFLICT(id) DO UPDATE SET synced_at=excluded.synced_at").bind(Date.now(),hash,payload)]);
    if (!recorded.meta?.changes) return reply({error:"Roster not accepted."},409);
    if (!result.meta?.changes) {
      const current = await env.DB.prepare("SELECT members FROM clan_roster_snapshot WHERE id=1").first();
      if (current?.members !== payload) return reply({ error: "Roster not changed (authorization or concurrent snapshot)." }, 409);
    }
    return reply({ success: true, count: members.length, changed: !!result.meta?.changes });
  } catch {
    return reply({ error: "Roster unavailable." }, 503);
  }
}
