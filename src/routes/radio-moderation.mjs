import { notifyRealtime } from "../realtime/adapter.mjs";
import { isAdmin, isDJ, radioAccess } from "../auth.mjs";
export async function handleRadioModeration(request,env,url,ensureRadioBanTables,ctx){
    function publishRadio(mutationId){
      if(!ctx||env.REALTIME_ENABLED!=="true"||!env.REALTIME_HUB||typeof ctx.waitUntil!=="function")return;
      try{ctx.waitUntil(notifyRealtime(env,"radio",mutationId));}catch{}
    }
    // Lista aktywnych blokad i historia moderacji — tylko administrator/DJ.
    if (url.pathname === "/api/radio/bans") {
      if (!(await isDJ(request, env))) return Response.json({ error: "Dostęp tylko dla administratora lub DJ." }, { status: 401, headers: { "Cache-Control": "no-store" } });
      await ensureRadioBanTables();
      if (request.method !== "GET") return Response.json({ error: "Metoda niedozwolona." }, { status: 405 });
      try {
        const [banned, history] = await Promise.all([
          env.DB.prepare("SELECT video_id AS videoId, title, thumbnail_url AS thumbnailUrl, banned_by_role AS bannedByRole, banned_at AS bannedAt FROM radio_banned_tracks ORDER BY banned_at DESC").all(),
          env.DB.prepare("SELECT id, video_id AS videoId, title, action, actor_role AS actorRole, created_at AS createdAt FROM radio_ban_history ORDER BY created_at DESC LIMIT 200").all()
        ]);
        return Response.json({ banned: banned.results || [], history: history.results || [] }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udało się pobrać listy zbanowanych utworów: " + String(err?.message || err) }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // Moderacja kolejki dostępna tylko dla administratora lub zalogowanego DJ.
    if (url.pathname === "/api/radio/admin") {
      // Authorize each request from D1. For the opt-in path the same verified
      // role labels the audit record; do not check the administrator twice.
      const access = env.CHAT_ADMIN_READ_OPTIMIZED === "true" ? await radioAccess(request, env) : null;
      if (!(access ? access.isDJ : await isDJ(request, env))) return Response.json({ error: "Wymagane zalogowanie jako administrator lub DJ." }, { status: 401, headers: { "Cache-Control": "no-store" } });
      await ensureRadioBanTables();
      if (request.method === "DELETE") {
        try {
          const body = await request.json();
          const id = Number(body.id);
          if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Nieprawidlowe ID utworu." }, { status: 400 });
          await env.DB.prepare("DELETE FROM radio_queue WHERE id = ? AND status = 'queued'").bind(id).run();
          const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
          publishRadio(mutationId);
          return Response.json({ success: true, ...(mutationId?{mutationId}:{}) }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json({ error: "Nie udalo sie usunac utworu: " + err.message }, { status: 500 });
        }
      }
      if (request.method === "POST") {
        try {
          const body = await request.json().catch(() => ({}));
          const action = String(body.action || "skip");
          if (action === "ban-track") {
            const videoId = String(body.videoId || "");
            if (!/^[\w-]{11}$/.test(videoId)) return Response.json({ error: "Nieprawidłowy identyfikator filmu YouTube." }, { status: 400 });
            const actorRole = (access ? access.isAdmin : await isAdmin(request, env)) ? "Administrator" : "DJ";
            const now = Date.now();
            const current = await env.DB.prepare("SELECT s.current_queue_id, s.video_id, s.started_at, q.title, q.thumbnail_url FROM radio_state s LEFT JOIN radio_queue q ON q.id = s.current_queue_id WHERE s.id = 1").first();

            // Banning the current track advances playback in the same D1 batch.
            if (current?.video_id === videoId) {
              const next = await env.DB.prepare("SELECT id, video_id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position, id) ASC, id ASC LIMIT 1").first();
              const nextVideoId = next?.video_id || null, nextStartedAt = next ? now : null;
              const results = await env.DB.batch([
                env.DB.prepare("UPDATE radio_state SET current_queue_id = ?, video_id = ?, started_at = ?, updated_at = ? WHERE id = 1 AND video_id = ? AND started_at = ?").bind(next?.id || null, nextVideoId, nextStartedAt, now, current.video_id, current.started_at),
                env.DB.prepare("INSERT OR IGNORE INTO radio_banned_tracks (video_id, title, thumbnail_url, banned_by_role, banned_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM radio_state WHERE id = 1 AND video_id IS ? AND started_at IS ?)").bind(videoId, String(current.title || videoId), current.thumbnail_url || null, actorRole, now, nextVideoId, nextStartedAt),
                env.DB.prepare("INSERT INTO radio_ban_history (video_id, title, action, actor_role, created_at) SELECT ?, ?, 'ban', ?, ? WHERE changes() > 0").bind(videoId, String(current.title || videoId), actorRole, now),
                env.DB.prepare("DELETE FROM radio_queue_skip_votes WHERE queue_id IN (SELECT id FROM radio_queue WHERE video_id = ? AND status = 'queued')").bind(videoId),
                env.DB.prepare("DELETE FROM radio_queue WHERE video_id = ? AND status IN ('queued','playing') AND EXISTS (SELECT 1 FROM radio_state WHERE id = 1 AND video_id IS ? AND started_at IS ?)").bind(videoId, nextVideoId, nextStartedAt),
                env.DB.prepare("UPDATE radio_queue SET status = 'playing' WHERE id = ? AND status = 'queued' AND EXISTS (SELECT 1 FROM radio_state WHERE id = 1 AND video_id IS ? AND started_at IS ?)").bind(next?.id || -1, nextVideoId, nextStartedAt),
                env.DB.prepare("DELETE FROM radio_skip_votes WHERE video_id = ? AND started_at = ?").bind(videoId, current.started_at)
              ]);
              if (!Number(results[0]?.meta?.changes || 0)) return Response.json({ error: "Utwór zdążył się zmienić. Odśwież radio i spróbuj ponownie." }, { status: 409 });
              const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
              publishRadio(mutationId);
              return Response.json({ success: true, ...(mutationId?{mutationId}:{}), banned: true, removedFromPlayback: true, next: !!next }, { headers: { "Cache-Control": "no-store" } });
            }

            const queued = await env.DB.prepare("SELECT id, title, thumbnail_url FROM radio_queue WHERE video_id = ? AND status = 'queued' LIMIT 1").bind(videoId).first();
            if (!queued) {
              const existing = await env.DB.prepare("SELECT video_id FROM radio_banned_tracks WHERE video_id = ?").bind(videoId).first();
              if (existing) return Response.json({ success: true, alreadyBanned: true }, { headers: { "Cache-Control": "no-store" } });
              return Response.json({ error: "Tego utworu nie ma już w kolejce ani w odtwarzaczu." }, { status: 409 });
            }
            const results = await env.DB.batch([
              env.DB.prepare("INSERT OR IGNORE INTO radio_banned_tracks (video_id, title, thumbnail_url, banned_by_role, banned_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM radio_queue WHERE id = ? AND status = 'queued')").bind(videoId, String(queued.title || videoId), queued.thumbnail_url || null, actorRole, now, queued.id),
              env.DB.prepare("INSERT INTO radio_ban_history (video_id, title, action, actor_role, created_at) SELECT ?, ?, 'ban', ?, ? WHERE changes() > 0").bind(videoId, String(queued.title || videoId), actorRole, now),
              env.DB.prepare("DELETE FROM radio_queue_skip_votes WHERE queue_id IN (SELECT id FROM radio_queue WHERE video_id = ? AND status = 'queued')").bind(videoId),
              env.DB.prepare("DELETE FROM radio_queue WHERE video_id = ? AND status = 'queued'").bind(videoId)
            ]);
            if (!Number(results[0]?.meta?.changes || 0)) return Response.json({ error: "Utwór zdążył zmienić miejsce. Odśwież kolejkę." }, { status: 409 });
            const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
            publishRadio(mutationId);
            return Response.json({ success: true, ...(mutationId?{mutationId}:{}), banned: true, removedFromQueue: true }, { headers: { "Cache-Control": "no-store" } });
          }
          if (action === "unban-track") {
            const videoId = String(body.videoId || "");
            if (!/^[\w-]{11}$/.test(videoId)) return Response.json({ error: "Nieprawidłowy identyfikator filmu YouTube." }, { status: 400 });
            const banned = await env.DB.prepare("SELECT title FROM radio_banned_tracks WHERE video_id = ?").bind(videoId).first();
            if (!banned) return Response.json({ error: "Tego utworu nie ma na liście zbanowanych." }, { status: 404 });
            const actorRole = (access ? access.isAdmin : await isAdmin(request, env)) ? "Administrator" : "DJ";
            const now = Date.now();
            const results = await env.DB.batch([
              env.DB.prepare("DELETE FROM radio_banned_tracks WHERE video_id = ?").bind(videoId),
              env.DB.prepare("INSERT INTO radio_ban_history (video_id, title, action, actor_role, created_at) SELECT ?, ?, 'unban', ?, ? WHERE changes() > 0").bind(videoId, banned.title, actorRole, now)
            ]);
            if (!Number(results[0]?.meta?.changes || 0)) return Response.json({ error: "Utwór został już odbanowany." }, { status: 409 });
            const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
            publishRadio(mutationId);
            return Response.json({ success: true, ...(mutationId?{mutationId}:{}), unbanned: true }, { headers: { "Cache-Control": "no-store" } });
          }
          if (action !== "skip" && action !== "remove-current") return Response.json({ error: "Nieznana operacja radia." }, { status: 400 });
          const state = await env.DB.prepare("SELECT current_queue_id, video_id, started_at FROM radio_state WHERE id = 1").first();
          if (!state?.video_id) return Response.json({ success: true, message: "Radio jest puste." });
          const next = await env.DB.prepare("SELECT id, video_id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position, id) ASC, id ASC LIMIT 1").first();
          const now = Date.now();
          const changed = await env.DB.prepare("UPDATE radio_state SET current_queue_id = ?, video_id = ?, started_at = ?, updated_at = ? WHERE id = 1 AND video_id = ? AND started_at = ?").bind(next?.id || null, next?.video_id || null, next ? now : null, now, state.video_id, state.started_at).run();
          if (Number(changed.meta?.changes || 0) === 0) return Response.json({ error: "Utwór zdążył się zmienić. Odśwież radio." }, { status: 409 });
          if (action === "remove-current") {
            if (state.current_queue_id) await env.DB.prepare("DELETE FROM radio_queue WHERE id = ?").bind(state.current_queue_id).run();
          } else if (state.current_queue_id) {
            await env.DB.prepare("UPDATE radio_queue SET status = 'played' WHERE id = ?").bind(state.current_queue_id).run();
          }
          if (next?.id) await env.DB.prepare("UPDATE radio_queue SET status = 'playing' WHERE id = ? AND status = 'queued'").bind(next.id).run();
          if (state.video_id && state.started_at) await env.DB.prepare("DELETE FROM radio_skip_votes WHERE video_id = ? AND started_at = ?").bind(state.video_id, state.started_at).run().catch(() => {});
          const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
          publishRadio(mutationId);
          return Response.json({ success: true, ...(mutationId?{mutationId}:{}), removed: action === "remove-current", next: !!next }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json({ error: "Nie udalo sie pominac utworu: " + err.message }, { status: 500 });
        }
      }
      return Response.json({ error: "Metoda niedozwolona." }, { status: 405 });
    }

  return null;
}
