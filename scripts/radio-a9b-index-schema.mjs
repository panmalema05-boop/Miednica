// Optional additive indexes, deliberately NOT an automatic migration.
// Inspect live schema and names before any separately authorized deployment.
// Apply atomically after confirming both names are unused or already identical.
export const a9bIndexSchema=Object.freeze([
 "CREATE INDEX IF NOT EXISTS idx_radio_pairing_client_latest_a9b ON radio_plugin_pairings(client_id,created_at DESC,token_hash DESC)",
 "CREATE INDEX IF NOT EXISTS idx_radio_queue_order_a9b ON radio_queue(status,COALESCE(queue_position,id),id)"
]);
// Only drop these if they were created for A9b. Never drop old indexes.
export const a9bIndexRollback=Object.freeze([
 "DROP INDEX IF EXISTS idx_radio_queue_order_a9b",
 "DROP INDEX IF EXISTS idx_radio_pairing_client_latest_a9b"
]);
