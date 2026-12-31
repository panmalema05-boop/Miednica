import { invalidateAchievementReporters } from "./adapter.mjs";

const validHash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

// Internal helpers only. Caller must authenticate administrator and resolve
// the selected pairing on the server. Never accept a raw token from the UI.
export async function grantAchievementReporter(env, hash) {
  if (!validHash(hash)) throw new TypeError("Invalid pairing identity");
  const result = await env.DB.prepare(
    "INSERT OR IGNORE INTO achievement_reporter_grants (token_hash,granted_at) SELECT p.token_hash,? FROM radio_plugin_pairings p WHERE p.token_hash=? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=p.token_hash)"
  ).bind(Date.now(),hash).run();
  return Number(result.meta?.changes || 0)>0;
}

export async function revokeAchievementReporter(env, hash) {
  if (!validHash(hash)) throw new TypeError("Invalid pairing identity");
  const result = await env.DB.prepare(
    "DELETE FROM achievement_reporter_grants WHERE token_hash=?"
  ).bind(hash).run();
  // Always invalidate, including retries after a previous successful deletion.
  const invalidated = await invalidateAchievementReporters(env,hash);
  return { changed: Number(result.meta?.changes || 0)>0, invalidated };
}
