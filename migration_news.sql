-- Uruchom jednorazowo na istniejącej bazie D1 (Cloudflare Dashboard lub wrangler d1 execute).
CREATE TABLE IF NOT EXISTS news_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT '',
    caption TEXT NOT NULL,
    image_url TEXT NOT NULL,
    date_label TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_posts_created_at ON news_posts (created_at DESC);
