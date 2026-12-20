-- Mennica Radio: trwała kolejka i wspólny stan odtwarzania
CREATE TABLE IF NOT EXISTS radio_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  thumbnail_url TEXT,
  requested_by TEXT NOT NULL DEFAULT 'Gość',
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','playing','played')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_radio_queue_status_id ON radio_queue(status, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_radio_queue_active_video ON radio_queue(video_id) WHERE status IN ('queued','playing');
CREATE TABLE IF NOT EXISTS radio_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  current_queue_id INTEGER,
  video_id TEXT,
  started_at INTEGER,
  updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO radio_state (id, current_queue_id, video_id, started_at, updated_at)
VALUES (1, NULL, NULL, NULL, unixepoch() * 1000);
CREATE TABLE IF NOT EXISTS radio_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  requested_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_radio_requests_ip_time ON radio_requests(ip_hash, requested_at);
