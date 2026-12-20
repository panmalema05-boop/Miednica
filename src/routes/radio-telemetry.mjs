export async function handleRadioTelemetry(request,env,url){
    // Browser playback telemetry used to animate the RuneLite track-title overlay.
    if (url.pathname === "/api/radio/plugin/track-progress" && request.method === "POST") {
      try {
        const origin = request.headers.get("Origin") || "";
        if (!origin || origin !== url.origin) {
          return Response.json({ error: "Track progress must be sent from the Mennica website." }, { status: 403, headers: { "Cache-Control": "no-store" } });
        }
        const body = await request.json();
        const videoId = String(body.videoId || "");
        const startedAt = Number(body.startedAt);
        const duration = Number(body.duration);
        const currentTime = Number(body.currentTime);
        const playing = body.playing === true;
        if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)
          || !Number.isSafeInteger(startedAt) || startedAt <= 0
          || !Number.isFinite(duration) || duration <= 0 || duration > 86400
          || !Number.isFinite(currentTime) || currentTime < 0 || currentTime > duration + 5) {
          return Response.json({ error: "Invalid track progress." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        const current = await env.DB.prepare(
          "SELECT video_id AS videoId, started_at AS startedAt FROM radio_state WHERE id = 1"
        ).first();
        if (!current || current.videoId !== videoId || Number(current.startedAt) !== startedAt) {
          return Response.json({ success: false, stale: true }, { status: 409, headers: { "Cache-Control": "no-store" } });
        }
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_track_progress (id INTEGER PRIMARY KEY CHECK(id = 1), video_id TEXT NOT NULL, started_at INTEGER NOT NULL, duration REAL NOT NULL, current_time REAL NOT NULL, playing INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
        await env.DB.prepare(
          "INSERT INTO radio_plugin_track_progress (id, video_id, started_at, duration, current_time, playing, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET video_id = excluded.video_id, started_at = excluded.started_at, duration = excluded.duration, current_time = excluded.current_time, playing = excluded.playing, updated_at = excluded.updated_at"
        ).bind(videoId, startedAt, duration, currentTime, playing ? 1 : 0, Date.now()).run();
        return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Unable to save current track progress." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // Mennica Radio RuneLite: current track title and live playback progress.
    if (url.pathname === "/api/radio/plugin/current-track" && request.method === "GET") {
      try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_track_progress (id INTEGER PRIMARY KEY CHECK(id = 1), video_id TEXT NOT NULL, started_at INTEGER NOT NULL, duration REAL NOT NULL, current_time REAL NOT NULL, playing INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
        const current = await env.DB.prepare(
          "SELECT s.video_id AS videoId, s.started_at AS startedAt, q.title AS title, p.duration AS duration, p.current_time AS currentTime, p.playing AS playing, p.updated_at AS progressUpdatedAt FROM radio_state s LEFT JOIN radio_queue q ON q.id = s.current_queue_id LEFT JOIN radio_plugin_track_progress p ON p.id = 1 AND p.video_id = s.video_id AND p.started_at = s.started_at WHERE s.id = 1"
        ).first();
        return Response.json({
          videoId: current?.videoId || null,
          startedAt: current?.startedAt || null,
          title: current?.title || null,
          duration: current?.duration || null,
          currentTime: current?.currentTime || 0,
          playing: current?.playing === 1,
          progressUpdatedAt: current?.progressUpdatedAt || null
        }, {
          headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
        });
      } catch (err) {
        return Response.json({ error: "Unable to read current track." }, {
          status: 500, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
        });
      }
    }

    // Mennica Radio RuneLite: opt-in stream of per-listener count announcements.
    if (url.pathname === "/api/radio/plugin/listener-events" && request.method === "GET") {
      try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_listener_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        const rawAfter = Number(url.searchParams.get("after") || 0);
        if (rawAfter === -1) {
          const latest = await env.DB.prepare("SELECT COALESCE(MAX(id), 0) AS cursor FROM radio_plugin_listener_events").first();
          return Response.json({ events: [], cursor: Number(latest?.cursor || 0) }, {
            headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
          });
        }
        const after = Number.isSafeInteger(rawAfter) && rawAfter >= 0 ? rawAfter : 0;
        const { results } = await env.DB.prepare(
          "SELECT id, message FROM radio_plugin_listener_events WHERE id > ? ORDER BY id ASC LIMIT 50"
        ).bind(after).all();
        const events = results || [];
        const cursor = events.length > 0 ? Number(events[events.length - 1].id) : after;
        return Response.json({ events, cursor }, {
          headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" }
        });
      } catch (err) {
        return Response.json({ error: "Nie udalo sie pobrac informacji o liczbie sluchaczy." }, {
          status: 500, headers: { "Cache-Control": "no-store" }
        });
      }
    }

  return null;
}
