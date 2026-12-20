-- Preserve existing pairings, nicknames and revocations.
-- Apply and verify before enabling RADIO_PAIRING_SCHEMA_READY.
CREATE TABLE IF NOT EXISTS radio_plugin_pairings (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS radio_plugin_nicks (token_hash TEXT PRIMARY KEY, nick TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS radio_plugin_revocations (token_hash TEXT PRIMARY KEY, revoked_at INTEGER NOT NULL);
