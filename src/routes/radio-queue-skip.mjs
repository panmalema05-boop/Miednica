import { cleanupRadioListeners } from "../storage/radio-listener-expiry.mjs";
import { notifyRealtime } from "../realtime/adapter.mjs";
export async function handleQueueSkip(request,env,url,ctx){
    // Mennica Radio: unanimous vote to remove one queued track without interrupting playback.
    if (url.pathname === "/api/radio/queue-skip" && request.method === "POST") {
      try {
        const body = await request.json();
        const clientId = String(body.clientId || "");
        const queueId = Number(body.queueId);
        if (!/^[a-zA-Z0-9_-]{12,80}$/.test(clientId)) return Response.json({ error: "Nieprawidłowy identyfikator słuchacza." }, { status: 400 });
        if (!Number.isSafeInteger(queueId) || queueId <= 0) return Response.json({ error: "Nieprawidłowy utwór w kolejce." }, { status: 400 });
        const now = Date.now();
        await cleanupRadioListeners(env, now - 45000);
        const listener = await env.DB.prepare("SELECT client_id FROM radio_listeners WHERE client_id = ? AND last_seen >= ?").bind(clientId, now - 45000).first();
        if (!listener) return Response.json({ error: "Włącz radio, aby zagłosować." }, { status: 403 });
        const queued = await env.DB.prepare("SELECT id FROM radio_queue WHERE id = ? AND status = 'queued'").bind(queueId).first();
        if (!queued) return Response.json({ error: "Tego utworu nie ma już w kolejce." }, { status: 409 });
        // A separate opt-in avoids changing the legacy self-bootstrap path.
        // Set only when both the queue vote table and index are verified.
        if (env.RADIO_QUEUE_SKIP_SCHEMA_READY !== "true" || env.RADIO_SKIP_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_queue_skip_votes (client_id TEXT NOT NULL, queue_id INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, queue_id))").run();
          await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_radio_queue_skip_votes_queue ON radio_queue_skip_votes(queue_id)").run();
        }
        await env.DB.prepare("DELETE FROM radio_queue_skip_votes WHERE queue_id = ? AND client_id NOT IN (SELECT client_id FROM radio_listeners WHERE last_seen >= ?)").bind(queueId, now - 45000).run();
        await env.DB.prepare("INSERT OR IGNORE INTO radio_queue_skip_votes (client_id, queue_id, voted_at) VALUES (?, ?, ?)").bind(clientId, queueId, now).run();
        const counts = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM radio_listeners WHERE last_seen >= ?) AS listeners, (SELECT COUNT(*) FROM radio_queue_skip_votes WHERE queue_id = ?) AS votes").bind(now - 45000, queueId).first();
        const listeners = Number(counts?.listeners || 0), votes = Number(counts?.votes || 0);
        let removed = false;
        if (listeners > 0 && votes >= listeners) {
          const result = await env.DB.prepare("DELETE FROM radio_queue WHERE id = ? AND status = 'queued'").bind(queueId).run();
          if (Number(result.meta?.changes || 0) > 0) {
            await env.DB.prepare("DELETE FROM radio_queue_skip_votes WHERE queue_id = ?").bind(queueId).run();
            removed = true;
          }
        }
        const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
        if(ctx&&env.REALTIME_ENABLED==="true"&&env.REALTIME_HUB&&typeof ctx.waitUntil==="function"){
          try{ctx.waitUntil(notifyRealtime(env,"radio",mutationId));}catch{}
        }
        return Response.json({ success: true, votes, listeners, removed, ...(mutationId?{mutationId}:{}) }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udało się przetworzyć głosu SKIP kolejki: " + String(err?.message || err) }, { status: 500 });
      }
    }


  return null;
}

