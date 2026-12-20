import { missingTable, missingColumn, readWithSchemaFallback } from "./schema-read-fallback.mjs";
export async function ensureClueWalletSchema(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS clue_skip_balances (token_hash TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)").run();
  await env.DB.prepare("ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0").run().catch(error=>{
    if(!/duplicate column name/i.test(String(error?.message||error))) throw error;
  });
}
export function readClueWallet(env, tokenHash) {
  return readWithSchemaFallback(
    ()=>env.DB.prepare("SELECT balance, hard_balance FROM clue_skip_balances WHERE token_hash = ?").bind(tokenHash).first(),
    e=>missingTable(e,["clue_skip_balances"])||missingColumn(e,["hard_balance"]),
    ()=>ensureClueWalletSchema(env)
  );
}
