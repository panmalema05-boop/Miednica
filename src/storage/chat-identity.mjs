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

export async function pairedChatNick(env, request) {
  let token;
  try { token = cookieValue(request, COOKIE); } catch (_) { return null; }
  if (!/^[a-f0-9]{64}$/.test(token || "")) return null;
  // Revocation and replacement both invalidate the session, even before cookie expiry.
  // Normal polls are read-only; the table is created on confirmation/revocation.
  const hash = await sha256(token);
  try {
    const row = await env.DB.prepare(
      "SELECT n.nick FROM chat_browser_sessions s JOIN radio_plugin_pairings p ON p.token_hash=s.pairing_token_hash JOIN radio_plugin_nicks n ON n.token_hash=p.token_hash WHERE s.session_hash=? AND s.expires_at>? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=p.token_hash)"
    ).bind(hash, Date.now()).first();
    return gameNick(row?.nick);
  } catch (error) {
    // A forged or obsolete cookie on a fresh install must not cause a 500.
    if (/no such table:\s*(?:chat_browser_sessions|radio_plugin_(?:pairings|nicks|revocations))/i.test(String(error?.message))) return null;
    throw error;
  }
}
