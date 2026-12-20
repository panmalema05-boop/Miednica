-- READ ONLY. Run against choinki-db; output contains schema, not private records.
SELECT type,name,sql FROM sqlite_master WHERE name IN (
 'radio_state','radio_queue','radio_listeners','radio_skip_votes','radio_queue_skip_votes',
 'radio_banned_tracks','radio_plugin_events','radio_plugin_status','radio_plugin_listener_events',
 'radio_listener_status','idx_radio_skip_votes_track','idx_radio_queue_skip_votes_queue',
 'idx_radio_listeners_last_seen','radio_listener_exact_count','radio_listener_exact_insert',
 'radio_listener_exact_delete','radio_listener_expiry_guard'
) ORDER BY type,name;
PRAGMA table_info(radio_queue);
PRAGMA table_info(radio_listeners);
PRAGMA table_info(radio_skip_votes);
PRAGMA table_info(radio_queue_skip_votes);
PRAGMA table_info(radio_banned_tracks);
PRAGMA table_info(radio_plugin_status);
PRAGMA table_info(radio_listener_status);
-- Counts, no user identifiers. Only after verifying these tables exist:
SELECT COUNT(*) AS listener_rows FROM radio_listeners;
SELECT COUNT(*) AS plugin_status_rows FROM radio_plugin_status WHERE id=1;
SELECT COUNT(*) AS listener_status_rows FROM radio_listener_status WHERE id=1;
