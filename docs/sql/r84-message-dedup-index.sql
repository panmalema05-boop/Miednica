-- Manual rehearsal only; not an automatic production migration.
CREATE INDEX IF NOT EXISTS idx_clan_achievements_message_created ON clan_achievements(raw_message, created_at DESC);
-- Rollback: DROP INDEX IF EXISTS idx_clan_achievements_message_created;
