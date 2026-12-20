-- Mennica Radio: aktywne słuchacze. Klient wysyła heartbeat co 15 sekund.
CREATE TABLE IF NOT EXISTS radio_listeners (
  client_id TEXT PRIMARY KEY,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_radio_listeners_last_seen ON radio_listeners(last_seen);

-- Shared SKIP votes, scoped to a track instance.
CREATE TABLE IF NOT EXISTS radio_skip_votes (
  client_id TEXT NOT NULL,
  video_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  voted_at INTEGER NOT NULL,
  PRIMARY KEY (client_id, video_id, started_at)
);
CREATE INDEX IF NOT EXISTS idx_radio_skip_votes_track ON radio_skip_votes(video_id, started_at);
