// Exact expiry, not a cached listener count. Enable only after optional schema bootstrap.
export function expiryGuardEnabled(env) {
  return env.RADIO_EXACT_COUNT_SCHEMA_READY === "true" && env.RADIO_EXPIRY_SCAN_GUARD_READY === "true";
}
export function listenerCleanupStatements(env, cutoff, returnExpired = false) {
  const returning = returnExpired ? " RETURNING client_id" : "";
  if (!expiryGuardEnabled(env)) {
    return [env.DB.prepare("DELETE FROM radio_listeners WHERE last_seen < ?" + returning).bind(cutoff)];
  }
  // Missing singleton falls back to a scan; absent schema is a configuration error.
  // CROSS JOIN evaluates the conservative lower bound before visiting listener rows.
  return [
    env.DB.prepare("DELETE FROM radio_listeners WHERE rowid IN (SELECT l.rowid FROM (SELECT COALESCE((SELECT lower_bound FROM radio_listener_expiry_guard WHERE id=1), -9007199254740991) AS lower_bound) AS g CROSS JOIN radio_listeners AS l WHERE g.lower_bound < ? AND l.last_seen < ?)" + returning).bind(cutoff,cutoff),
    env.DB.prepare("UPDATE radio_listener_expiry_guard SET lower_bound=COALESCE((SELECT MIN(last_seen) FROM radio_listeners),9007199254740991) WHERE id=1 AND lower_bound < ?").bind(cutoff)
  ];
}
export async function cleanupRadioListeners(env, cutoff) {
  const statements=listenerCleanupStatements(env,cutoff);
  if (statements.length===1) return statements[0].run();
  return env.DB.batch(statements);
}
