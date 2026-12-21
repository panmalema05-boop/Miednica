// Chat authentication is deliberately separate from the public radio listener ID.
// Only a successful one-time RuneLite pairing confirmation issues this credential.
import { cookieValue, sha256, toHex } from "../auth.mjs";
import { gameNick } from "./radio-paired-nick.mjs";

const COOKIE = "__Host-mennica_chat_session";
const MAX_AGE = 31536000; // one year, like the existing pairing browser cookie

export async function ensureChatSessionTable(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS chat_browser_sessions (session_hash TEXT PRIMARY KEY, pairing_token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL)").run();
}

export async function newChatSession(now) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  return {
    hash: await sha256(token),
    expiresAt: now + MAX_AGE * 1000,
    cookie: COOKIE + "=" + token + "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + MAX_AGE
  };
}

// Keep read-only history and mutation authorization on the very same identity predicate.
const CHAT_IDENTITY_SQL = "SELECT n.nick FROM chat_browser_sessions s JOIN radio_plugin_pairings p ON p.token_hash=s.pairing_token_hash JOIN radio_plugin_nicks n ON n.token_hash=p.token_hash WHERE s.session_hash=? AND s.expires_at>? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=p.token_hash)";
const CHAT_HISTORY_SQL = "SELECT id, username, content, created_at FROM messages ORDER BY id DESC LIMIT 40";

async function chatSessionHash(request) {
  let token;
  try { token = cookieValue(request, COOKIE); } catch (_) { return null; }
  if (!/^[a-f0-9]{64}$/.test(token || "")) return null;
  return sha256(token);
}

export async function pairedChatNick(env, request) {
  const hash = await chatSessionHash(request);
  if (!hash) return null;
  // Revocation and replacement both invalidate the session, even before cookie expiry.
  // Normal polls are read-only; the table is created on confirmation/revocation.
  try {
    const row = await env.DB.prepare(CHAT_IDENTITY_SQL).bind(hash, Date.now()).first();
    return gameNick(row?.nick);
  } catch (error) {
    // A forged or obsolete cookie on a fresh install must not cause a 500.
    if (/no such table:\s*(?:chat_browser_sessions|radio_plugin_(?:pairings|nicks|revocations))/i.test(String(error?.message))) return null;
    throw error;
  }
}

// Single D1 statement for paired GETs only. Union emits a separate internal
// identity row even when chat is empty; it is never included in public history.
export async function readChatHistory(env, request) {
  if (env.CHAT_ADMIN_READ_OPTIMIZED === "true") {
    const hash = await chatSessionHash(request).catch(() => null);
    if (hash) {
      try {
        const { results } = await env.DB.prepare(
          "WITH history AS (" + CHAT_HISTORY_SQL + "), identity AS (" + CHAT_IDENTITY_SQL + ") " +
          "SELECT 0 AS kind,id,username,content,created_at,NULL AS chat_nick FROM history UNION ALL " +
          "SELECT 1,NULL,NULL,NULL,NULL,nick FROM identity ORDER BY kind,id DESC"
        ).bind(hash, Date.now()).all();
        const messages = [];
        let nick = null;
        for (const row of results) {
          if (row.kind === 1) nick = gameNick(row.chat_nick);
          else messages.push({id:row.id,username:row.username,content:row.content,created_at:row.created_at});
        }
        return { messages: messages.reverse(), nick };
      } catch {
        // Preserve the original degraded path: public history remains readable
        // even when a missing identity table or operational error prevents auth.
        // Never create a table or cache authorization; fallback rechecks D1.
      }
    }
  }
  const { results } = await env.DB.prepare(CHAT_HISTORY_SQL).all();
  const nick = await pairedChatNick(env, request).catch(() => null);
  return { messages: results.reverse(), nick };
}
