import { notifyPluginEvents } from "../realtime/adapter.mjs";
export async function handleRadioEvents(request,env,url,ctx){
    // Discord announcements: preserve the RuneLite notification trigger and also forward
    // supported message data into the shared website noticeboard feed.
    if (url.pathname === "/api/radio/plugin/discord-webhook" && request.method === "POST") {
      const suppliedSecret = url.searchParams.get("key") || "";
      const expectedSecret = env.DISCORD_WEBHOOK_SECRET || "";
      if (!expectedSecret || suppliedSecret !== expectedSecret) {
        return Response.json({ error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } });
      }
      try {
        // Keep this insert unconditional: RuneLite continues receiving its existing notification
        // even if WebhookBridge sends an empty or unsupported payload.
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_discord_events (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL)").run();
        await env.DB.prepare("INSERT INTO radio_plugin_discord_events (created_at) VALUES (?)").bind(Date.now()).run();
        await notifyPluginEvents(env,ctx);

        let boardPostStored = false;
        try {
        const rawBody = await request.text();
        // Oversized or non-JSON bodies remain valid notification triggers, but are not stored
        // on the public noticeboard.
        if (rawBody && new TextEncoder().encode(rawBody).length <= 65536) {
          let payload = null;
          try { payload = JSON.parse(rawBody); } catch {}
          if (payload && typeof payload === "object" && !Array.isArray(payload)) {
            const data = payload.data && typeof payload.data === "object" ? payload.data : payload;
            const message = data.message && typeof data.message === "object"
              ? data.message
              : (payload.message && typeof payload.message === "object" ? payload.message : data);
            const channelValue = data.channel ?? payload.channel ?? message.channel ?? null;
            const channel = channelValue && typeof channelValue === "object" ? channelValue : {};
            const authorValue = message.author ?? data.author ?? payload.author ?? null;
            const memberValue = message.member ?? data.member ?? payload.member ?? null;
            const userCandidates = [
              authorValue, message.user, memberValue && memberValue.user,
              data.user, data.member && data.member.user, payload.user,
              payload.member && payload.member.user
            ].filter(value => value && typeof value === "object");
            const author = userCandidates[0] || {};
            const authorIdCandidate = userCandidates.map(user => user.id).find(value => value != null && String(value).trim())
              ?? data.author_id ?? payload.author_id ?? message.author_id ?? "";
            const channelId = String(
              channel.id ?? message.channel_id ?? message.channelId ?? data.channel_id ?? payload.channel_id ?? ""
            ).trim();
            // This endpoint has its own secret and is configured in WebhookBridge for Ogłoszenia.
            // Do not apply DISCORD_EVENTS_CHANNEL_ID here: that belongs only to the Eventy receiver.
            const channelName = String(
              channel.name || (typeof channelValue === "string" ? channelValue : "") ||
              data.channel_name || payload.channel_name || "ogłoszenia"
            ).trim() || "ogłoszenia";

            const contentCandidates = [
              message.content, message.text, data.content, data.text, payload.content, payload.text,
              payload.message_content, payload.messageContent,
              typeof payload.message === "string" ? payload.message : ""
            ];
            const contentValue = contentCandidates.find(value => typeof value === "string" && value.trim()) || "";
            const content = contentValue.trim().slice(0, 4000);

            const rawAttachments = message.attachments ?? data.attachments ?? payload.attachments ?? [];
            const attachments = (Array.isArray(rawAttachments) ? rawAttachments : [])
              .slice(0, 10)
              .map(item => {
                const source = typeof item === "string" ? { url: item } : (item || {});
                const rawUrl = String(source.url ?? source.attachment_url ?? source.proxy_url ?? "").trim();
                if (!/^https:\/\//i.test(rawUrl)) return null;
                return {
                  url: rawUrl.slice(0, 2000),
                  filename: String(source.filename ?? source.name ?? "").slice(0, 180),
                  content_type: String(source.content_type ?? source.contentType ?? "").slice(0, 120)
                };
              })
              .filter(Boolean);

            if (content || attachments.length) {
              const authorName = String(
                userCandidates.map(user => user.global_name || user.display_name || user.displayName || user.username || user.name).find(Boolean) ||
                (typeof authorValue === "string" ? authorValue : "") ||
                data.author_name || data.username || payload.author_name || payload.username || "Użytkownik Discord"
              ).trim().slice(0, 100) || "Użytkownik Discord";
              const authorId = String(authorIdCandidate || "").trim().slice(0, 40) || null;
              const avatarDirect = userCandidates.map(user =>
                user.avatar_url || user.avatarUrl || user.avatarURL || user.display_avatar_url ||
                user.displayAvatarURL || user.profile_image_url || user.icon_url ||
                (typeof user.avatar === "string" && /^https:\/\//i.test(user.avatar) ? user.avatar : "")
              ).find(Boolean) || data.author_avatar_url || data.avatar_url || payload.author_avatar_url || payload.avatar_url || "";
              let authorAvatarUrl = String(avatarDirect || "").trim();
              const avatarHash = userCandidates.map(user => user.avatar_hash || user.avatarHash ||
                (typeof user.avatar === "string" && /^[a-zA-Z0-9_]+$/.test(user.avatar) ? user.avatar : "")).find(Boolean) || "";
              const guildIdForAvatar = String(message.guild_id ?? message.guildId ?? data.guild_id ?? payload.guild_id ?? "").trim();
              const memberAvatar = String(memberValue && (memberValue.avatar || memberValue.avatar_hash) || "").trim();
              if (!authorAvatarUrl && authorId && avatarHash) {
                const extension = avatarHash.startsWith("a_") ? "gif" : "png";
                authorAvatarUrl = `https://cdn.discordapp.com/avatars/${authorId}/${avatarHash}.${extension}?size=128`;
              }
              if (!authorAvatarUrl && authorId && memberAvatar && /^[a-zA-Z0-9_]+$/.test(memberAvatar) && guildIdForAvatar) {
                authorAvatarUrl = `https://cdn.discordapp.com/guilds/${guildIdForAvatar}/users/${authorId}/avatars/${memberAvatar}.png?size=128`;
              }
              if (!authorAvatarUrl && authorId && /^\d{16,22}$/.test(authorId)) {
                const defaultIndex = Number((BigInt(authorId) >> 22n) % 6n);
                authorAvatarUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIndex}.png`;
              }
              try {
                const avatarUrl = new URL(authorAvatarUrl);
                if (avatarUrl.protocol !== "https:" || !["cdn.discordapp.com", "media.discordapp.net"].includes(avatarUrl.hostname)) authorAvatarUrl = "";
                else authorAvatarUrl = avatarUrl.href.slice(0, 2000);
              } catch { authorAvatarUrl = ""; }

              const messageId = String(message.id ?? data.message_id ?? payload.message_id ?? "").trim().slice(0, 40) || null;
              const guildId = String(message.guild_id ?? message.guildId ?? data.guild_id ?? payload.guild_id ?? "").trim();
              const timestampValue = message.timestamp ?? message.created_at ?? data.timestamp ?? data.created_at ?? payload.timestamp ?? payload.created_at;
              let createdAt = Date.now();
              if (typeof timestampValue === "number" && Number.isFinite(timestampValue)) {
                createdAt = timestampValue < 1000000000000 ? Math.round(timestampValue * 1000) : Math.round(timestampValue);
              } else if (typeof timestampValue === "string") {
                const parsed = Date.parse(timestampValue);
                if (Number.isFinite(parsed)) createdAt = parsed;
              }
              let messageUrl = String(
                message.url ?? message.jump_url ?? message.jumpUrl ?? data.message_url ?? data.jump_url ??
                payload.message_url ?? payload.jump_url ?? ""
              ).trim();
              if (!/^https:\/\//i.test(messageUrl)) {
                messageUrl = messageId && channelId && guildId
                  ? `https://discord.com/channels/${guildId}/${channelId}/${messageId}`
                  : "";
              }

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

              if (messageId) {
                await env.DB.prepare(
                  "INSERT INTO discord_event_posts (discord_message_id, content, author_name, author_id, author_avatar_url, channel_id, channel_name, message_url, attachments_json, created_at, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(discord_message_id) DO UPDATE SET content = excluded.content, author_name = excluded.author_name, author_id = excluded.author_id, author_avatar_url = excluded.author_avatar_url, channel_id = excluded.channel_id, channel_name = excluded.channel_name, message_url = excluded.message_url, attachments_json = excluded.attachments_json, created_at = excluded.created_at, received_at = excluded.received_at"
                ).bind(messageId, content, authorName, authorId, authorAvatarUrl || null, channelId || null, channelName.slice(0, 80), messageUrl || null, JSON.stringify(attachments), createdAt, Date.now()).run();
              } else {
                await env.DB.prepare(
                  "INSERT INTO discord_event_posts (discord_message_id, content, author_name, author_id, author_avatar_url, channel_id, channel_name, message_url, attachments_json, created_at, received_at) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                ).bind(content, authorName, authorId, authorAvatarUrl || null, channelId || null, channelName.slice(0, 80), messageUrl || null, JSON.stringify(attachments), createdAt, Date.now()).run();
              }
              await env.DB.prepare(
                "DELETE FROM discord_event_posts WHERE id NOT IN (SELECT id FROM discord_event_posts ORDER BY created_at DESC, id DESC LIMIT 100)"
              ).run();
              boardPostStored = true;
            }
          }
        }
        } catch {
          // Board forwarding must never suppress the existing RuneLite notification trigger.
          boardPostStored = false;
        }
        return Response.json({ success: true, board_post_stored: boardPostStored }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Unable to record Discord announcement." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // Mennica Radio RuneLite: publiczny, anonimowy strumień komunikatów.
    // Endpoint nie przyjmuje danych gracza i zwraca wyłącznie gotowe teksty oraz ID zdarzeń.
    if (url.pathname === "/api/radio/plugin/events" && request.method === "GET") {
      try {
        // Utwórz tabelę również przy pierwszym odpytywaniu przez plugin,
        // nawet jeśli heartbeat strony nie zdążył jeszcze jej zainicjalizować.
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        const rawAfter = Number(url.searchParams.get("after") || 0);
        if (rawAfter === -1) {
          const latest = await env.DB.prepare("SELECT COALESCE(MAX(id), 0) AS cursor FROM radio_plugin_events").first();
          return Response.json({ events: [], cursor: Number(latest?.cursor || 0) }, {
            headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
          });
        }
        const after = Number.isSafeInteger(rawAfter) && rawAfter >= 0 ? rawAfter : 0;
        const { results } = await env.DB.prepare(
          "SELECT id, message FROM radio_plugin_events WHERE id > ? ORDER BY id ASC LIMIT 50"
        ).bind(after).all();
        const events = results || [];
        const cursor = events.length > 0
          ? Number(events[events.length - 1].id)
          : after;
        return Response.json({ events, cursor }, {
          headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
        });
      } catch (err) {
        return Response.json({ error: "Nie udało się pobrać komunikatów Mennica Radio." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // Mennica Radio RuneLite: anonymous Discord announcement event stream.
    if (url.pathname === "/api/radio/plugin/discord-events" && request.method === "GET") {
      try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_discord_events (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL)").run();
        const rawAfter = Number(url.searchParams.get("after") || 0);
        if (rawAfter === -1) {
          const latest = await env.DB.prepare("SELECT COALESCE(MAX(id), 0) AS cursor FROM radio_plugin_discord_events").first();
          return Response.json({ events: [], cursor: Number(latest?.cursor || 0) }, {
            headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
          });
        }
        const after = Number.isSafeInteger(rawAfter) && rawAfter >= 0 ? rawAfter : 0;
        const { results } = await env.DB.prepare(
          "SELECT id FROM radio_plugin_discord_events WHERE id > ? ORDER BY id ASC LIMIT 50"
        ).bind(after).all();
        const events = results || [];
        const cursor = events.length > 0 ? Number(events[events.length - 1].id) : after;
        return Response.json({ events, cursor }, {
          headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
        });
      } catch (err) {
        return Response.json({ error: "Unable to fetch Discord announcement events." }, {
          status: 500, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
        });
      }
    }

  return null;
}
