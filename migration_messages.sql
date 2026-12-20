-- Dla ISTNIEJĄCEJ bazy: dodaje tylko brakującą tabelę czatu. Dane choinek i głosów zostają.
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_id TEXT NOT NULL,
    username TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_messages_discord_id ON messages (discord_id, id DESC);
