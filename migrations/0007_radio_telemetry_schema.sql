-- Preserve the existing telemetry schema and data. Apply locally before enabling the readiness flag.
CREATE TABLE IF NOT EXISTS radio_plugin_track_progress (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  video_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  duration REAL NOT NULL,
  current_time REAL NOT NULL,
  playing INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
