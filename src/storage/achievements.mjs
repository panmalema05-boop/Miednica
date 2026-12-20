    // Clan achievements: D1 stores permanent event metadata and the latest ten
    // original screenshots as ordered BLOB chunks. Tables are created lazily.
export async function ensureClanAchievementTables(env) {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_achievements (id INTEGER PRIMARY KEY AUTOINCREMENT, event_key TEXT NOT NULL UNIQUE, category TEXT NOT NULL, player_name TEXT NOT NULL, item_name TEXT NOT NULL DEFAULT '', value_gp INTEGER NOT NULL DEFAULT 0, source_name TEXT NOT NULL DEFAULT '', raw_message TEXT NOT NULL, source_timestamp INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, share_token_hash TEXT, share_owner_token_hash TEXT, share_token_used_at INTEGER)").run();
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_clan_achievements_created ON clan_achievements(created_at DESC)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_drop_photos (id INTEGER PRIMARY KEY AUTOINCREMENT, achievement_id INTEGER NOT NULL UNIQUE, object_key TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)").run();
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_clan_drop_photos_created ON clan_drop_photos(created_at DESC)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_drop_photo_chunks (photo_id INTEGER NOT NULL, chunk_index INTEGER NOT NULL, chunk_data BLOB NOT NULL, PRIMARY KEY (photo_id, chunk_index))").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_monthly_gp_reset_state (id INTEGER PRIMARY KEY CHECK(id = 1), reset_at INTEGER NOT NULL DEFAULT 0)").run();
      await env.DB.prepare("INSERT OR IGNORE INTO clan_monthly_gp_reset_state (id, reset_at) VALUES (1, 0)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_weekly_reset_state (id INTEGER PRIMARY KEY CHECK(id = 1), top_reset_at INTEGER NOT NULL DEFAULT 0, all_reset_at INTEGER NOT NULL DEFAULT 0)").run();
      await env.DB.prepare("INSERT OR IGNORE INTO clan_weekly_reset_state (id, top_reset_at, all_reset_at) VALUES (1, 0, 0)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_weekly_player_entries (player_key TEXT PRIMARY KEY, player_name TEXT NOT NULL, entry_count INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_monthly_player_entries (player_key TEXT PRIMARY KEY, player_name TEXT NOT NULL, entry_count INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_weekly_aggregate_record (id INTEGER PRIMARY KEY CHECK(id = 1), value_gp INTEGER NOT NULL DEFAULT 0, week_start INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS clan_weekly_record_reset_state (id INTEGER PRIMARY KEY CHECK(id = 1), reset_at INTEGER NOT NULL DEFAULT 0)").run();
      await env.DB.prepare("INSERT OR IGNORE INTO clan_weekly_record_reset_state (id, reset_at) VALUES (1, 0)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_pairings (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
}
