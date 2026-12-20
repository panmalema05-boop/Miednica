import { sha256 } from "../auth.mjs";
export async function handleRadioSkip(request,env,url,ensureRadioBanTables){
    // RuneLite reads the authoritative vote state for the paired listener and current track.
    if (url.pathname === "/api/radio/plugin/skip-status" && request.method === "POST") {
      try {
        const body = await request.json();
        const token = String(body.token || "");
        const videoId = String(body.videoId || "");
        const startedAt = Number(body.startedAt);
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || !Number.isFinite(startedAt)) {
          return Response.json({ error: "Invalid RuneLite skip-status request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        const now = Date.now();
        const tokenHash = await sha256(token);
        const pairing = await env.DB.prepare("SELECT client_id FROM radio_plugin_pairings WHERE token_hash = ?").bind(tokenHash).first();
        if (!pairing) return Response.json({ active: false, votes: 0, listeners: 0, voted: false }, { headers: { "Cache-Control": "no-store" } });
        const clientId = String(pairing.client_id || "");
        await env.DB.prepare("DELETE FROM radio_listeners WHERE last_seen < ?").bind(now - 45000).run();
        const listener = await env.DB.prepare("SELECT client_id FROM radio_listeners WHERE client_id = ? AND last_seen >= ?").bind(clientId, now - 45000).first();
        if (!listener) return Response.json({ active: false, votes: 0, listeners: 0, voted: false }, { headers: { "Cache-Control": "no-store" } });
        const current = await env.DB.prepare("SELECT video_id, started_at FROM radio_state WHERE id = 1").first();
        if (!current?.video_id || current.video_id !== videoId || Number(current.started_at) !== startedAt) {
          return Response.json({ active: true, votes: 0, listeners: 0, voted: false, trackChanged: true }, { headers: { "Cache-Control": "no-store" } });
        }
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_skip_votes (client_id TEXT NOT NULL, video_id TEXT NOT NULL, started_at INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, video_id, started_at))").run();
        await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_radio_skip_votes_track ON radio_skip_votes(video_id, started_at)").run();
        const counts = await env.DB.prepare(
          "SELECT (SELECT COUNT(*) FROM radio_listeners WHERE last_seen >= ?) AS listeners, (SELECT COUNT(*) FROM radio_skip_votes WHERE video_id = ? AND started_at = ?) AS votes, (SELECT COUNT(*) FROM radio_skip_votes WHERE client_id = ? AND video_id = ? AND started_at = ?) AS own_vote"
        ).bind(now - 45000, videoId, startedAt, clientId, videoId, startedAt).first();
        return Response.json({
          active: true,
          votes: Number(counts?.votes || 0),
          listeners: Number(counts?.listeners || 0),
          voted: Number(counts?.own_vote || 0) > 0
        }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Could not read RuneLite SKIP status." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // RuneLite SKIP resolves its paired browser session, then uses the same vote row as the website.
    if (url.pathname === "/api/radio/plugin/skip" && request.method === "POST") {
      await ensureRadioBanTables();
      try {
        const body = await request.json();
        const token = String(body.token || "");
        const videoId = String(body.videoId || "");
        const startedAt = Number(body.startedAt);
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || !Number.isFinite(startedAt)) {
          return Response.json({ error: "Invalid RuneLite skip request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        const now = Date.now();
        const tokenHash = await sha256(token);
        const pairing = await env.DB.prepare("SELECT client_id FROM radio_plugin_pairings WHERE token_hash = ?").bind(tokenHash).first();
        if (!pairing) return Response.json({ error: "Connect RuneLite to the Mennica website first." }, { status: 403, headers: { "Cache-Control": "no-store" } });
        const clientId = String(pairing.client_id || "");
        await env.DB.prepare("DELETE FROM radio_listeners WHERE last_seen < ?").bind(now - 45000).run();
        const listener = await env.DB.prepare("SELECT client_id FROM radio_listeners WHERE client_id = ? AND last_seen >= ?").bind(clientId, now - 45000).first();
        if (!listener) return Response.json({ error: "Keep the Mennica website open and the radio turned on to vote." }, { status: 403, headers: { "Cache-Control": "no-store" } });
        const current = await env.DB.prepare("SELECT current_queue_id, video_id, started_at FROM radio_state WHERE id = 1").first();
        if (!current?.video_id || current.video_id !== videoId || Number(current.started_at) !== startedAt) {
          return Response.json({ error: "The track has changed. Refresh the vote." }, { status: 409, headers: { "Cache-Control": "no-store" } });
        }
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_skip_votes (client_id TEXT NOT NULL, video_id TEXT NOT NULL, started_at INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, video_id, started_at))").run();
        await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_radio_skip_votes_track ON radio_skip_votes(video_id, started_at)").run();
        await env.DB.prepare("DELETE FROM radio_skip_votes WHERE client_id NOT IN (SELECT client_id FROM radio_listeners WHERE last_seen >= ?)").bind(now - 45000).run();
        await env.DB.prepare("INSERT OR IGNORE INTO radio_skip_votes (client_id, video_id, started_at, voted_at) VALUES (?, ?, ?, ?)").bind(clientId, videoId, startedAt, now).run();
        const counts = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM radio_listeners WHERE last_seen >= ?) AS listeners, (SELECT COUNT(*) FROM radio_skip_votes WHERE video_id = ? AND started_at = ?) AS votes").bind(now - 45000, videoId, startedAt).first();
        const listeners = Number(counts?.listeners || 0), votes = Number(counts?.votes || 0);
        let skipped = false;
        if (listeners > 0 && votes >= listeners) {
          const next = await env.DB.prepare("SELECT id, video_id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position, id) ASC, id ASC LIMIT 1").first();
          const changed = await env.DB.prepare("UPDATE radio_state SET current_queue_id = ?, video_id = ?, started_at = ?, updated_at = ? WHERE id = 1 AND video_id = ? AND started_at = ?").bind(next?.id || null, next?.video_id || null, next ? now : null, now, videoId, startedAt).run();
          if (Number(changed.meta?.changes || 0) > 0) {
            await env.DB.batch([
              env.DB.prepare("UPDATE radio_queue SET status = 'played' WHERE id = ?").bind(current.current_queue_id),
              env.DB.prepare("UPDATE radio_queue SET status = 'playing' WHERE id = ?").bind(next?.id || -1),
              env.DB.prepare("DELETE FROM radio_skip_votes WHERE video_id = ? AND started_at = ?").bind(videoId, startedAt)
            ]);
            skipped = true;
          }
        }
        return Response.json({ success: true, votes, listeners, skipped }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Could not process RuneLite SKIP vote." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // Mennica Radio: unanimous SKIP vote for the current track.
    if (url.pathname === "/api/radio/skip" && request.method === "POST") {
      await ensureRadioBanTables();
      try {
        const body = await request.json();
        const clientId = String(body.clientId || "");
        const videoId = String(body.videoId || "");
        const startedAt = Number(body.startedAt);
        if (!/^[a-zA-Z0-9_-]{12,80}$/.test(clientId)) return Response.json({ error: "Nieprawidłowy identyfikator słuchacza." }, { status: 400 });
        const now = Date.now();
        await env.DB.prepare("DELETE FROM radio_listeners WHERE last_seen < ?").bind(now - 45000).run();
        const listener = await env.DB.prepare("SELECT client_id FROM radio_listeners WHERE client_id = ? AND last_seen >= ?").bind(clientId, now - 45000).first();
        if (!listener) return Response.json({ error: "Włącz radio, aby zagłosować." }, { status: 403 });
        const current = await env.DB.prepare("SELECT current_queue_id, video_id, started_at FROM radio_state WHERE id = 1").first();
        if (!current?.video_id || current.video_id !== videoId || Number(current.started_at) !== startedAt) return Response.json({ error: "Utwór zdążył się zmienić. Odświeżono głosowanie." }, { status: 409 });
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_skip_votes (client_id TEXT NOT NULL, video_id TEXT NOT NULL, started_at INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, video_id, started_at))").run();
        await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_radio_skip_votes_track ON radio_skip_votes(video_id, started_at)").run();
        await env.DB.prepare("DELETE FROM radio_skip_votes WHERE client_id NOT IN (SELECT client_id FROM radio_listeners WHERE last_seen >= ?)").bind(now - 45000).run();
        await env.DB.prepare("INSERT OR IGNORE INTO radio_skip_votes (client_id, video_id, started_at, voted_at) VALUES (?, ?, ?, ?)").bind(clientId, videoId, startedAt, now).run();
        const counts = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM radio_listeners WHERE last_seen >= ?) AS listeners, (SELECT COUNT(*) FROM radio_skip_votes WHERE video_id = ? AND started_at = ?) AS votes").bind(now - 45000, videoId, startedAt).first();
        const listeners = Number(counts?.listeners || 0), votes = Number(counts?.votes || 0);
        let skipped = false;
        if (listeners > 0 && votes >= listeners) {
          const next = await env.DB.prepare("SELECT id, video_id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position, id) ASC, id ASC LIMIT 1").first();
          const changed = await env.DB.prepare("UPDATE radio_state SET current_queue_id = ?, video_id = ?, started_at = ?, updated_at = ? WHERE id = 1 AND video_id = ? AND started_at = ?").bind(next?.id || null, next?.video_id || null, next ? now : null, now, videoId, startedAt).run();
          if (Number(changed.meta?.changes || 0) > 0) {
            await env.DB.batch([
              env.DB.prepare("UPDATE radio_queue SET status = 'played' WHERE id = ?").bind(current.current_queue_id),
              env.DB.prepare("UPDATE radio_queue SET status = 'playing' WHERE id = ?").bind(next?.id || -1),
              env.DB.prepare("DELETE FROM radio_skip_votes WHERE video_id = ? AND started_at = ?").bind(videoId, startedAt)
            ]);
            skipped = true;
          }
        }
        return Response.json({ success: true, votes, listeners, skipped }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        const message = String(err?.message || err);
        if (/no such table:\s*radio_skip_votes/i.test(message)) {
          return Response.json({ error: "Nie udało się przygotować tabeli głosów SKIP w D1: " + message }, { status: 503 });
        }
        return Response.json({ error: "Nie udało się przetworzyć głosu SKIP: " + message }, { status: 500 });
      }
    }

  return null;
}
