-- Existing radio_queue.queue_position must be verified separately via PRAGMA table_info.
-- If missing, use the existing conditional ensureRadioBanTables helper before enabling readiness.
-- Do not enable RADIO_MODERATION_SCHEMA_READY until all four schema requirements are verified.
CREATE TABLE IF NOT EXISTS radio_banned_tracks (video_id TEXT PRIMARY KEY, title TEXT NOT NULL, thumbnail_url TEXT, banned_by_role TEXT NOT NULL, banned_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS radio_ban_history (id INTEGER PRIMARY KEY AUTOINCREMENT, video_id TEXT NOT NULL, title TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('ban','unban')), actor_role TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_radio_ban_history_created ON radio_ban_history(created_at DESC);
