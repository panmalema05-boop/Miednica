const SESSION_COOKIE = "__Host-admin_session";
const DJ_SESSION_COOKIE = "__Host-dj_session";
// Cloudflare Workers WebCrypto ogranicza PBKDF2 do 100000 iteracji.
const PBKDF2_ITERATIONS = 100000;
function toHex(bytes) { return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join(""); }
function fromHex(hex) { return new Uint8Array((hex.match(/.{1,2}/g) || []).map(x => parseInt(x, 16))); }
async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromHex(saltHex), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, key, 256);
  return toHex(bits);
}
async function sha256(value) { return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
function cookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim()); }
  return "";
}
async function isAdmin(request, env) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return false;
  const row = await env.DB.prepare("SELECT token_hash FROM admin_sessions WHERE token_hash = ? AND expires_at > ?").bind(await sha256(token), Date.now()).first();
  return !!row;
}
function sessionCookie(token, maxAge=43200) { return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`; }

async function isDJ(request, env) {
  if (await isAdmin(request, env)) return true;
  return isDJSession(request, env);
}

// Internal session lookup; callers must separately check admin if needed.
async function isDJSession(request, env) {
  const token = cookieValue(request, DJ_SESSION_COOKIE);
  if (!token) return false;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS dj_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)").run();
  const row = await env.DB.prepare("SELECT token_hash FROM dj_sessions WHERE token_hash = ? AND expires_at > ?").bind(await sha256(token), Date.now()).first();
  return !!row;
}

export { SESSION_COOKIE, DJ_SESSION_COOKIE, toHex, fromHex, hashPassword, sha256, cookieValue, isAdmin, sessionCookie, isDJ, isDJSession };
