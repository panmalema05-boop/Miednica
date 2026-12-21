import { missingTable, readWithSchemaFallback } from "./storage/schema-read-fallback.mjs";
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
async function adminSessionRow(request, env, includeExpiry = false) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;
  return env.DB.prepare("SELECT " + (includeExpiry ? "expires_at" : "token_hash") + " FROM admin_sessions WHERE token_hash = ? AND expires_at > ?").bind(await sha256(token), Date.now()).first();
}
async function isAdmin(request, env) {
  return !!(await adminSessionRow(request,env));
}
// A role snapshot stays local to the current handler invocation. Never cache it
// across HTTP requests: expiry, logout and DJ password changes must take effect.
async function radioAccess(request, env, { readFirst = false } = {}) {
  const admin = await isAdmin(request, env);
  return { isAdmin: admin, isDJ: admin || await isDJSession(request, env, { readFirst }) };
}
function sessionCookie(token, maxAge=43200) { return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`; }

async function isDJ(request, env) {
  if (await isAdmin(request, env)) return true;
  return isDJSession(request, env);
}

// Internal session lookup; callers must separately check admin if needed.
async function djSessionRow(request, env, { readFirst = false, includeExpiry = false } = {}) {
  const token = cookieValue(request, DJ_SESSION_COOKIE);
  if (!token) return null;
  const initialize = () => env.DB.prepare("CREATE TABLE IF NOT EXISTS dj_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)").run();
  const read = async () => env.DB.prepare("SELECT " + (includeExpiry ? "expires_at" : "token_hash") + " FROM dj_sessions WHERE token_hash = ? AND expires_at > ?").bind(await sha256(token), Date.now()).first();
  // Only the read-only status endpoint opts in. Existing action authorization
  // always follows the original path and every check still validates D1.
  let row;
  if (readFirst) row = await readWithSchemaFallback(read, error => missingTable(error, ["dj_sessions"]), initialize);
  else { await initialize(); row = await read(); }
  return row;
}
async function isDJSession(request,env,options){return !!(await djSessionRow(request,env,options));}
// Private status deadline, no additional SQL or persisted authorization.
async function radioAccessDeadline(request,env,{readFirst=false}={}){
  const admin=await adminSessionRow(request,env,true);
  const dj=admin||await djSessionRow(request,env,{readFirst,includeExpiry:true});
  return {access:{isAdmin:!!admin,isDJ:!!dj},expiresAt:dj?.expires_at??null};
}

export { SESSION_COOKIE, DJ_SESSION_COOKIE, toHex, fromHex, hashPassword, sha256, cookieValue, isAdmin, sessionCookie, isDJ, isDJSession, radioAccess, radioAccessDeadline };
