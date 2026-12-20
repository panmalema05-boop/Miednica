-- Mennica Radio: wspolna pauza/wznowienie kontrolowana przez administratora
ALTER TABLE radio_state ADD COLUMN paused INTEGER NOT NULL DEFAULT 0;
ALTER TABLE radio_state ADD COLUMN paused_at INTEGER;
