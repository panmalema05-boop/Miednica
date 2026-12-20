-- Preserve existing queue votes; apply before enabling RADIO_QUEUE_VOTES_SCHEMA_READY.
CREATE TABLE IF NOT EXISTS radio_queue_skip_votes (client_id TEXT NOT NULL, queue_id INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, queue_id));
CREATE INDEX IF NOT EXISTS idx_radio_queue_skip_votes_queue ON radio_queue_skip_votes(queue_id);
