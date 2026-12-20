-- Prepare heartbeat schema before removing runtime initialization.
-- Existing plugin messages and status rows are preserved.
CREATE TABLE IF NOT EXISTS radio_plugin_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS radio_plugin_status (id INTEGER PRIMARY KEY CHECK(id = 1), listener_count INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS radio_plugin_listener_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL);
INSERT OR IGNORE INTO radio_plugin_status (id, listener_count) VALUES (1, 0);
CREATE TABLE IF NOT EXISTS radio_listener_status (id INTEGER PRIMARY KEY CHECK(id = 1), has_listeners INTEGER NOT NULL DEFAULT 1);
INSERT OR IGNORE INTO radio_listener_status (id, has_listeners) VALUES (1, 1);
