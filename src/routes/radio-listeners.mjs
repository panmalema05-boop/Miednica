export async function handleRadioListeners(request,env,url){
    // Mennica Radio: obecność słuchaczy (heartbeat); wpis wygasa po 45 sekundach.
    if (url.pathname === "/api/radio/listeners" && request.method === "POST") {
      try {
        const body = await request.json();
        const clientId = String(body.clientId || "");
        if (!/^[a-zA-Z0-9_-]{12,80}$/.test(clientId)) {
          return Response.json({ error: "Nieprawidłowy identyfikator słuchacza." }, { status: 400 });
        }
        const now = Date.now();
        if (body.enabled === true) {
          await env.DB.prepare(
            "INSERT INTO radio_listeners (client_id, last_seen) VALUES (?, ?) ON CONFLICT(client_id) DO UPDATE SET last_seen = excluded.last_seen"
          ).bind(clientId, now).run();
        } else {
          await env.DB.prepare("DELETE FROM radio_listeners WHERE client_id = ?").bind(clientId).run();
        }
        await env.DB.prepare("DELETE FROM radio_listeners WHERE last_seen < ?").bind(now - 45000).run();
        const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM radio_listeners WHERE last_seen >= ?").bind(now - 45000).first();
        const count = Number(row?.count || 0);

        // Mennica Radio RuneLite: publikuj tylko anonimowe komunikaty o progach liczby słuchaczy.
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_status (id INTEGER PRIMARY KEY CHECK(id = 1), listener_count INTEGER NOT NULL DEFAULT 0)").run();
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_listener_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        await env.DB.prepare("INSERT OR IGNORE INTO radio_plugin_status (id, listener_count) VALUES (1, 0)").run();
        const pluginStatus = await env.DB.prepare("SELECT listener_count FROM radio_plugin_status WHERE id = 1").first();
        const previousPluginCount = Number(pluginStatus?.listener_count || 0);
        // Listener-count announcements are capped at 50, while the website keeps its real count.
        const announcedCount = Math.min(count, 50);
        const previousAnnouncedCount = Math.min(previousPluginCount, 50);
        if (announcedCount !== previousAnnouncedCount) {
          // Warunkowy update ogranicza ryzyko zdublowania komunikatu przy równoległych heartbeat'ach.
          const statusChanged = await env.DB.prepare(
            "UPDATE radio_plugin_status SET listener_count = ? WHERE id = 1 AND listener_count = ?"
          ).bind(announcedCount, previousPluginCount).run();
          if (Number(statusChanged.meta?.changes || 0) > 0) {
            // Create one combined listener-count announcement for each newly joined listener.
            if (announcedCount > previousAnnouncedCount) {
              for (let listenerCount = previousAnnouncedCount + 1; listenerCount <= announcedCount; listenerCount++) {
                const noun = listenerCount === 1 ? "osoba" : (listenerCount >= 2 && listenerCount <= 4 ? "osoby" : "osob");
                const verb = listenerCount >= 2 && listenerCount <= 4 ? "bawia sie" : "bawi sie";
                let message;
                const suffixes = {
                  2: "Impreza sie rozkreca!",
                  5: "DJ napierdalaaaaaaaaaj",
                  15: "15 sluchaczyyy wixa w chuuuuuuuuuuuuuuuuuuuuuuuuuj!",
                  25: "Ale tlumy!",
                  50: "Mennica w najlepsze!"
                };
                if (listenerCount === 1) {
                  message = "Ktos rozkreca imprezke na Miednicy! Kliknij na mnie ppm i wbijaj sluchac razem!";
                } else if (listenerCount === 10) {
                  message = "Aktualnie 10 osob nakurwia wegorza reka jak zlamana nananananana !@!!@@!@";
                } else {
                  message = "Aktualnie " + listenerCount + " " + noun + " " + verb + " razem z nami!";
                  if (suffixes[listenerCount]) {
                    message += " " + suffixes[listenerCount];
                  }
                }
                await env.DB.prepare("INSERT INTO radio_plugin_listener_events (message, created_at) VALUES (?, ?)").bind(message, now).run();
              }
              await env.DB.prepare("DELETE FROM radio_plugin_listener_events WHERE id NOT IN (SELECT id FROM radio_plugin_listener_events ORDER BY id DESC LIMIT 5000)").run();
            }

            // The end-of-party notice remains a standalone event because the listener count is zero.
            if (previousPluginCount > 0 && count === 0) {
              await env.DB.prepare("INSERT INTO radio_plugin_events (message, created_at) VALUES (?, ?)").bind("Imprezka dobiegla konca... :(", now).run();
              await env.DB.prepare("DELETE FROM radio_plugin_events WHERE id NOT IN (SELECT id FROM radio_plugin_events ORDER BY id DESC LIMIT 5000)").run();
            }
          }
        }

        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_listener_status (id INTEGER PRIMARY KEY CHECK(id = 1), has_listeners INTEGER NOT NULL DEFAULT 1)").run();
        await env.DB.prepare("INSERT OR IGNORE INTO radio_listener_status (id, has_listeners) VALUES (1, 1)").run();
        const previous = await env.DB.prepare("SELECT has_listeners FROM radio_listener_status WHERE id = 1").first();
        if (count === 0 && Number(previous?.has_listeners ?? 1) === 1) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM radio_queue"),
            env.DB.prepare("UPDATE radio_state SET current_queue_id = NULL, video_id = NULL, started_at = NULL, updated_at = ? WHERE id = 1").bind(now)
          ]);
          await env.DB.prepare("DELETE FROM radio_skip_votes").run().catch(() => {});
          await env.DB.prepare("DELETE FROM radio_queue_skip_votes").run().catch(() => {});
        }
        await env.DB.prepare("UPDATE radio_listener_status SET has_listeners = ? WHERE id = 1 AND has_listeners IS NOT ?").bind(count > 0 ? 1 : 0, count > 0 ? 1 : 0).run();
        return Response.json({ success: true, count }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udało się zaktualizować licznika słuchaczy: " + err.message }, { status: 500 });
      }
    }

  return null;
}
