import { notifyTelemetryLease } from "../realtime/adapter.mjs";
export async function handleRadioTelemetry(request,env,url,ctx){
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
        const reporter = request.headers.get("X-Radio-Telemetry-Reporter") || "";
        if (env.RADIO_TELEMETRY_REPORTER_READY === "true" && env.RADIO_TELEMETRY_SCHEMA_READY === "true" && /^[a-zA-Z0-9_-]{12,80}$/.test(reporter)) {
          // A single atomic lease/write. A paused or expired reporter can be
          // replaced, but a delayed sample cannot overwrite a newer track.
          const leaseMs = 22000;
          const now = Date.now(), cutoff = now - leaseMs;
          // Optional read-first standby path: avoid rejected writes while another
          // reporter holds a valid lease. The atomic write below remains authoritative.
          if(env.RADIO_TELEMETRY_STANDBY_READ_FIRST === "true"){
            const active = await env.DB.prepare("SELECT s.video_id AS videoId, s.started_at AS startedAt, p.reporter_id AS reporterId, p.playing AS playing, p.updated_at AS updatedAt FROM radio_state s LEFT JOIN radio_plugin_track_progress p ON p.id=1 AND p.video_id=s.video_id AND p.started_at=s.started_at WHERE s.id=1").first();
            if(!active || active.videoId!==videoId || Number(active.startedAt)!==startedAt) return Response.json({success:false,stale:true},{status:409,headers:{"Cache-Control":"no-store"}});
            if(active.reporterId && active.reporterId!==reporter && active.playing===1 && active.updatedAt>cutoff) return Response.json({success:true,reporter:false,retryAfterMs:Math.max(1000,Math.min(leaseMs,Number(active.updatedAt)+leaseMs-now))},{headers:{"Cache-Control":"no-store"}});
          }
          const result = await env.DB.prepare(
            "INSERT INTO radio_plugin_track_progress (id, video_id, started_at, duration, current_time, playing, updated_at, reporter_id) SELECT 1, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM radio_state WHERE id=1 AND video_id=? AND started_at=?) ON CONFLICT(id) DO UPDATE SET video_id=excluded.video_id, started_at=excluded.started_at, duration=excluded.duration, current_time=excluded.current_time, playing=excluded.playing, updated_at=excluded.updated_at, reporter_id=excluded.reporter_id WHERE radio_plugin_track_progress.video_id IS NOT excluded.video_id OR radio_plugin_track_progress.started_at IS NOT excluded.started_at OR radio_plugin_track_progress.reporter_id IS NULL OR radio_plugin_track_progress.reporter_id=excluded.reporter_id OR radio_plugin_track_progress.playing=0 OR radio_plugin_track_progress.updated_at <= ?"
          ).bind(videoId,startedAt,duration,currentTime,playing?1:0,now,reporter,videoId,startedAt,cutoff).run();
          if (Number(result.meta?.changes || 0)>0) {
            // Best-effort push: D1 remains authoritative; no push on standby
            // or paused samples. Do not delay the legacy HTTP response.
            if(playing&&env.RADIO_TELEMETRY_WS_ENABLED==="true"&&env.REALTIME_ENABLED==="true"&&env.REALTIME_HUB&&typeof ctx?.waitUntil==="function"){
              try{ctx.waitUntil(notifyTelemetryLease(env,videoId,startedAt,now+leaseMs));}catch{}
            }
            return Response.json({success:true,reporter:true,leaseMs},{headers:{"Cache-Control":"no-store"}});
          }
          // Distinguish stale-track denial from a live standby. Successful
          // claims use one statement; unsuccessful claims preserve 409.
          const current = await env.DB.prepare("SELECT s.video_id AS videoId, s.started_at AS startedAt, p.updated_at AS leaseUpdatedAt, p.playing AS leasePlaying FROM radio_state s LEFT JOIN radio_plugin_track_progress p ON p.id=1 AND p.video_id=s.video_id AND p.started_at=s.started_at WHERE s.id=1").first();
          if (!current || current.videoId !== videoId || Number(current.startedAt) !== startedAt) {
            return Response.json({success:false,stale:true},{status:409,headers:{"Cache-Control":"no-store"}});
          }
          // Do not renew a lease when suppressing a standby; it must expire
          // even if the previous reporter crashed, and a new track bypasses it.
          const remaining=current.leasePlaying===1&&Number.isFinite(Number(current.leaseUpdatedAt))?Number(current.leaseUpdatedAt)+leaseMs-Date.now():1000;
          return Response.json({success:true,reporter:false,retryAfterMs:Math.max(1000,Math.min(leaseMs,remaining))},{headers:{"Cache-Control":"no-store"}});
        }
        // Schema-ready, non-lease path: validate the current track and store the
        // sample in one statement, so an advance between read/write cannot
        // permit stale playback data to overwrite the current track.
        if (env.RADIO_TELEMETRY_SCHEMA_READY === "true") {
          // Old tabs omit the reporter header. Keep them compatible without
          // incorrectly extending another tab's reporter lease.
          const clearReporter=env.RADIO_TELEMETRY_REPORTER_READY === "true" ? ", reporter_id=NULL" : "";
          const result = await env.DB.prepare(
            "INSERT INTO radio_plugin_track_progress (id, video_id, started_at, duration, current_time, playing, updated_at) SELECT 1, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM radio_state WHERE id=1 AND video_id=? AND started_at=?) ON CONFLICT(id) DO UPDATE SET video_id=excluded.video_id, started_at=excluded.started_at, duration=excluded.duration, current_time=excluded.current_time, playing=excluded.playing, updated_at=excluded.updated_at" + clearReporter
          ).bind(videoId,startedAt,duration,currentTime,playing?1:0,Date.now(),videoId,startedAt).run();
          if (Number(result.meta?.changes || 0) === 0) {
            return Response.json({ success: false, stale: true }, { status: 409, headers: { "Cache-Control": "no-store" } });
          }
          return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
        }
        const current = await env.DB.prepare(
          "SELECT video_id AS videoId, started_at AS startedAt FROM radio_state WHERE id = 1"
        ).first();
        if (!current || current.videoId !== videoId || Number(current.startedAt) !== startedAt) {
          return Response.json({ success: false, stale: true }, { status: 409, headers: { "Cache-Control": "no-store" } });
        }
        // Enable only after the track-progress schema migration is verified.
        if (env.RADIO_TELEMETRY_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_track_progress (id INTEGER PRIMARY KEY CHECK(id = 1), video_id TEXT NOT NULL, started_at INTEGER NOT NULL, duration REAL NOT NULL, current_time REAL NOT NULL, playing INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
        }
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
        // Enable only after the track-progress schema migration is verified.
        if (env.RADIO_TELEMETRY_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_track_progress (id INTEGER PRIMARY KEY CHECK(id = 1), video_id TEXT NOT NULL, started_at INTEGER NOT NULL, duration REAL NOT NULL, current_time REAL NOT NULL, playing INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
        }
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
        if (env.RADIO_HEARTBEAT_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_listener_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        }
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
