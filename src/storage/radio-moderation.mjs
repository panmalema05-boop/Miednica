export async function ensureRadioBanTables(env) {
      // Enable only after verifying the moderation tables, index and queue_position column.
      if (env.RADIO_MODERATION_SCHEMA_READY === "true") return;
      const columns = await env.DB.prepare("PRAGMA table_info(radio_queue)").all();
      if (!columns.results?.some(column => column.name === "queue_position")) {
        try { await env.DB.prepare("ALTER TABLE radio_queue ADD COLUMN queue_position INTEGER").run(); }
        catch (error) { if (!/duplicate column name/i.test(String(error.message))) throw error; }
      }
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_banned_tracks (video_id TEXT PRIMARY KEY, title TEXT NOT NULL, thumbnail_url TEXT, banned_by_role TEXT NOT NULL, banned_at INTEGER NOT NULL)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_ban_history (id INTEGER PRIMARY KEY AUTOINCREMENT, video_id TEXT NOT NULL, title TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('ban','unban')), actor_role TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
      await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_radio_ban_history_created ON radio_ban_history(created_at DESC)").run();
}
