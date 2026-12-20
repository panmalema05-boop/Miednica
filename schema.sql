-- Pełny schemat dla NOWEJ bazy D1 (choinki-db).
-- Jeśli baza już istnieje i ma dane, użyj tylko migration_messages.sql.

CREATE TABLE IF NOT EXISTS trees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    author TEXT NOT NULL,
    image TEXT NOT NULL,
    votes INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS votes (
    discord_id TEXT PRIMARY KEY,
    tree_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Czat (używany przez /api/chat w worker.js)
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_id TEXT NOT NULL,
    username TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_messages_discord_id ON messages (discord_id, id DESC);

-- Dane przykładowe: wstawiane tylko gdy tabela trees jest pusta,
-- więc ponowne uruchomienie schematu nie dubluje choinek.
INSERT INTO trees (name, author, image, votes)
SELECT * FROM (
    SELECT 'Złota Elegancja', 'Kowalski#1234', 'https://images.unsplash.com/photo-1543589077-47d81606c1bf?auto=format&fit=crop&w=600&q=80', 14
    UNION ALL
    SELECT 'Leśna Opowieść', 'anna_nowak', 'https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=600&q=80', 21
    UNION ALL
    SELECT 'Czerwone Tradycje', 'marek_dev', 'https://images.unsplash.com/photo-1576919228236-a097c32a5cd4?auto=format&fit=crop&w=600&q=80', 9
)
WHERE NOT EXISTS (SELECT 1 FROM trees);


-- Trwałe wpisy w zakładce Newsy
CREATE TABLE IF NOT EXISTS news_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT '',
    caption TEXT NOT NULL,
    image_url TEXT NOT NULL,
    date_label TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_posts_created_at ON news_posts (created_at DESC);
