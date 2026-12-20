import { missingTable, readWithSchemaFallback } from "./schema-read-fallback.mjs";
import { cookieValue } from "../auth.mjs";
const clientPattern=/^[a-zA-Z0-9_-]{12,80}$/;
export function gameNick(value){
  const nick=String(value||"").replace(/\u00a0/g," ").trim();
  return /^[A-Za-z0-9 _-]{1,12}$/.test(nick)?nick:null;
}
export async function ensurePairedNickTables(env){
  // Enable only after the pairing, nick and revocation tables are verified.
  if(env.RADIO_PAIRING_SCHEMA_READY==="true")return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_pairings (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_nicks (token_hash TEXT PRIMARY KEY, nick TEXT NOT NULL)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_revocations (token_hash TEXT PRIMARY KEY, revoked_at INTEGER NOT NULL)").run();
}
export async function pairedNick(env,request,clientId){
  // The HttpOnly browser cookie takes precedence over a user-supplied ID.
  const cookie=cookieValue(request,"__Host-mennica_radio_client");
  const id=clientPattern.test(cookie||"")?cookie:String(clientId||"");
  if(!clientPattern.test(id))return {id:"",nick:null};
  const row=await readWithSchemaFallback(
    ()=>env.DB.prepare("SELECT n.nick FROM radio_plugin_pairings p LEFT JOIN radio_plugin_nicks n ON n.token_hash=p.token_hash WHERE p.client_id=? ORDER BY p.created_at DESC,p.token_hash DESC LIMIT 1").bind(id).first(),
    e=>missingTable(e,["radio_plugin_pairings","radio_plugin_nicks"]),
    ()=>ensurePairedNickTables(env)
  );
  return {id,nick:gameNick(row?.nick)};
}
export function pairedNickCookie(id){
  return "__Host-mennica_radio_client="+id+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000";
}
export async function storePairedNick(env,hash,nick){
  await env.DB.prepare("INSERT INTO radio_plugin_nicks (token_hash,nick) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM radio_plugin_revocations WHERE token_hash=?) ON CONFLICT(token_hash) DO UPDATE SET nick=excluded.nick WHERE nick<>excluded.nick").bind(hash,nick,hash).run();
}
