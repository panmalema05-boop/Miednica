-- Preserve existing votes; apply before enabling RADIO_SKIP_SCHEMA_READY.
CREATE TABLE IF NOT EXISTS radio_skip_votes (client_id TEXT NOT NULL, video_id TEXT NOT NULL, started_at INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, video_id, started_at));
CREATE INDEX IF NOT EXISTS idx_radio_skip_votes_track ON radio_skip_votes(video_id, started_at);
