-- Synthetic data only; never execute against production.
CREATE TABLE radio_queue(id INTEGER PRIMARY KEY, queue_position INTEGER);
INSERT INTO radio_queue VALUES(1,42);
CREATE TABLE clue_skip_balances(token_hash TEXT PRIMARY KEY,balance INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL);
INSERT INTO clue_skip_balances VALUES('wallet-test',3,100);
CREATE TABLE radio_plugin_pairings(token_hash TEXT PRIMARY KEY,client_id TEXT NOT NULL,created_at INTEGER NOT NULL);
INSERT INTO radio_plugin_pairings VALUES('hash-test','client-test-123',100);
CREATE TABLE radio_plugin_nicks(token_hash TEXT PRIMARY KEY,nick TEXT NOT NULL);
INSERT INTO radio_plugin_nicks VALUES('hash-test','Player One');
CREATE TABLE radio_skip_votes(client_id TEXT NOT NULL,video_id TEXT NOT NULL,started_at INTEGER NOT NULL,voted_at INTEGER NOT NULL,PRIMARY KEY(client_id,video_id,started_at));
INSERT INTO radio_skip_votes VALUES('client-test-123','abcdefghijk',100,101);
CREATE TABLE radio_ban_history(id INTEGER PRIMARY KEY AUTOINCREMENT,video_id TEXT NOT NULL,title TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('ban','unban')),actor_role TEXT NOT NULL,created_at INTEGER NOT NULL);
INSERT INTO radio_ban_history(video_id,title,action,actor_role,created_at) VALUES('abcdefghijk','Track','ban','admin',100);
