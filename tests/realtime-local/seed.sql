-- Synthetic state, only for the disposable local native Worker test.
INSERT INTO radio_queue (id,video_id,title,status,created_at) VALUES
 (1,'abcdefghijk','Fixture A','playing',100),
 (2,'lmnopqrstuv','Fixture B','queued',101),
 (3,'12345678901','Fixture C','queued',102),
 (4,'44444444444','Fixture D','queued',103),
 (5,'55555555555','Fixture E','queued',104),
 (6,'66666666666','Fixture F','queued',105);
UPDATE radio_state SET current_queue_id=1,video_id='abcdefghijk',started_at=123,updated_at=123 WHERE id=1;
INSERT INTO admin_sessions (token_hash,expires_at) VALUES ('2fb6e9af013951e6781b6ebaa221cb130d27d0444ce5071d00abadbc9be9cf89', (unixepoch()+3600)*1000);

ALTER TABLE radio_queue ADD COLUMN queue_position INTEGER;
CREATE TABLE IF NOT EXISTS clue_skip_balances(token_hash TEXT PRIMARY KEY,balance INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,hard_balance INTEGER NOT NULL DEFAULT 0);
INSERT INTO clue_skip_balances (token_hash,balance,hard_balance,updated_at) VALUES ('ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb',2,1,100);
