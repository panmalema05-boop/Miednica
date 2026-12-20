export async function handleDiscordFeed(request,env,url){
    // Public feed for the OSRS-style Events noticeboard on the Home tab.
    if (url.pathname === "/api/discord/events" && request.method === "GET") {
      try {
        if(env.DISCORD_FEED_SCHEMA_READY!=="true"){
        await env.DB.prepare(
          "CREATE TABLE IF NOT EXISTS discord_event_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, discord_message_id TEXT UNIQUE, content TEXT NOT NULL, author_name TEXT NOT NULL, author_id TEXT, author_avatar_url TEXT, channel_id TEXT, channel_name TEXT, message_url TEXT, attachments_json TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, received_at INTEGER NOT NULL)"
        ).run();
        const avatarColumn = await env.DB.prepare("PRAGMA table_info(discord_event_posts)").all();
        if (!(avatarColumn.results || []).some(column => column.name === "author_avatar_url")) {
          await env.DB.prepare("ALTER TABLE discord_event_posts ADD COLUMN author_avatar_url TEXT").run();
        }
        await env.DB.prepare(
          "CREATE INDEX IF NOT EXISTS idx_discord_event_posts_created ON discord_event_posts(created_at DESC, id DESC)"
        ).run();
        }
        const requestedLimit = Number(url.searchParams.get("limit") || 20);
        const limit = Number.isInteger(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 20;
        const { results } = await env.DB.prepare(
          "SELECT id, discord_message_id AS message_id, content, author_name, author_id, author_avatar_url, channel_name, message_url, attachments_json, created_at FROM discord_event_posts ORDER BY created_at DESC, id DESC LIMIT ?"
        ).bind(limit).all();
        const events = (results || []).map(row => {
          let attachments = [];
          try { attachments = JSON.parse(row.attachments_json || "[]"); } catch {}
          return {
            id: row.id,
            message_id: row.message_id,
            content: row.content,
            author_name: row.author_name,
            author_id: row.author_id,
            author_avatar_url: row.author_avatar_url,
            channel_name: row.channel_name,
            message_url: row.message_url,
            attachments,
            created_at: row.created_at
          };
        });
        return Response.json({ events }, { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
      } catch (err) {
        return Response.json({ error: "Unable to fetch Discord events." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

  return null;
}
