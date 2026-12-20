-- Fresh databases receive both balances.
-- Existing databases must be inspected with PRAGMA table_info(clue_skip_balances).
-- If hard_balance is missing, apply ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0 separately.
-- Verify both columns before enabling CLUE_WALLET_SCHEMA_READY.
CREATE TABLE IF NOT EXISTS clue_skip_balances (
 token_hash TEXT PRIMARY KEY,
 balance INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL,
 hard_balance INTEGER NOT NULL DEFAULT 0
);
