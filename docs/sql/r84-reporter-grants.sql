-- Manual rehearsal only; deliberately outside automatic migrations.
-- A grant authorizes reporter optimization, not game identity or drop authenticity.
CREATE TABLE IF NOT EXISTS achievement_reporter_grants (
 token_hash TEXT PRIMARY KEY NOT NULL CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
 granted_at INTEGER NOT NULL CHECK(granted_at>=0)
);
-- Rollback: disable registry and ACK first; retain grants for audit.
-- DROP TABLE achievement_reporter_grants only after explicit approval.
