import { listenerCleanupStatements } from "../storage/radio-listener-expiry.mjs";
import { notifyRealtime, ensureRadioPresenceAlarm, notifyPluginEvents, notifyPrivateSession } from "../realtime/adapter.mjs";
// Only skip an UPDATE that would store precisely the same value.
export function listenerUpsert(env,clientId,now){
  const guard=env.RADIO_PRESENCE_DEDUP_ENABLED==="true"
    ? " WHERE radio_listeners.last_seen IS NOT excluded.last_seen" : "";
  return env.DB.prepare("INSERT INTO radio_listeners (client_id, last_seen) VALUES (?, ?) ON CONFLICT(client_id) DO UPDATE SET last_seen = excluded.last_seen"+guard).bind(clientId,now);
}
export async function handleRadioListeners(request,env,url,ctx,transport=null){
    // Mennica Radio: obecność słuchaczy (heartbeat); wpis wygasa po 45 sekundach.
    if (url.pathname === "/api/radio/listeners" && request.method === "POST") {
      try {
        const expiryOnly = transport?.expiryOnly === true;
        const body = expiryOnly ? { enabled: false } : await request.json();
        const clientId = String(body.clientId || "");
        if (!expiryOnly && !/^[a-zA-Z0-9_-]{12,80}$/.test(clientId)) {
          return Response.json({ error: "Nieprawidłowy identyfikator słuchacza." }, { status: 400 });
        }
        const now = Date.now();
        const refreshOnly=transport?.refreshOnly===true;
        if(refreshOnly&&(body.enabled!==true||env.RADIO_EXACT_COUNT_SCHEMA_READY!=="true"))return Response.json({success:false},{status:409});
        if (expiryOnly && (env.RADIO_PRESENCE_ALARM_ENABLED !== "true" || env.RADIO_EXACT_COUNT_SCHEMA_READY !== "true" || env.RADIO_HEARTBEAT_SCHEMA_READY !== "true")) return Response.json({success:false},{status:409});
        // Confirm alarm coverage after the listener mutation commits.
        const armAfterJoin = async count => {
          if (!expiryOnly && !refreshOnly && body.enabled === true && count > 0 && env.RADIO_PRESENCE_ALARM_ENABLED === "true") await ensureRadioPresenceAlarm(env);
        };
        let sessionTransition=true;
        const notifySession=async()=>{
          if(!sessionTransition||expiryOnly||refreshOnly||env.PLUGIN_PRIVATE_SESSION_ENABLED!=="true")return;
          await notifyPrivateSession(env,clientId);
        };
        let row;
        if (env.RADIO_EXACT_COUNT_SCHEMA_READY === "true") {
          // Opt-in: prove stable, nonempty presence in the same atomic batch
          // as mutation/expiry. No process cache or extra freshness window.
          const emptyCheck = env.RADIO_EMPTY_STEADY_READY === "true" && body.enabled !== true;
          const steadyCheck = (body.enabled === true || emptyCheck) &&
            env.RADIO_HEARTBEAT_SCHEMA_READY === "true" &&
            env.RADIO_PRESENCE_STEADY_READY === "true";
          // D1 batch is atomic: no other writer can insert an expired row
          // between cleanup and reading the trigger-maintained exact total.
          const mutation = refreshOnly
            ? env.DB.prepare("UPDATE radio_listeners SET last_seen = MAX(last_seen, ?) WHERE client_id = ? AND last_seen >= ?").bind(now,clientId,now-45000)
            : body.enabled === true
            ? listenerUpsert(env,clientId,now)
            : env.DB.prepare("DELETE FROM radio_listeners WHERE client_id = ?").bind(clientId);
          const returnExpired=env.PLUGIN_PRIVATE_SESSION_ENABLED==="true";
          const cleanupIndex=(returnExpired&&!expiryOnly&&!refreshOnly?1:0)+(expiryOnly?0:1);
          const results = await env.DB.batch([
            ...(env.PLUGIN_PRIVATE_SESSION_ENABLED==="true"&&!expiryOnly&&!refreshOnly ? [env.DB.prepare("SELECT EXISTS(SELECT 1 FROM radio_listeners WHERE client_id=? AND last_seen>=?) AS active").bind(clientId,now-45000)] : []),
            ...(expiryOnly ? [] : [mutation]),
            ...listenerCleanupStatements(env, now - 45000, returnExpired),
            env.DB.prepare(steadyCheck
              ? "SELECT count, (SELECT listener_count FROM radio_plugin_status WHERE id=1) AS plugin_count, (SELECT has_listeners FROM radio_listener_status WHERE id=1) AS has_listeners FROM radio_listener_exact_count WHERE id=1"
              : "SELECT count FROM radio_listener_exact_count WHERE id = 1")
          ]);
          if(refreshOnly&&Number(results[0].meta?.changes||0)!==1)return Response.json({success:false},{status:409});
          if(!expiryOnly&&!refreshOnly&&env.PLUGIN_PRIVATE_SESSION_ENABLED==="true")sessionTransition=Boolean(Number(results[0].results[0].active))!==(body.enabled===true);
          if(returnExpired){
            for(const expired of results[cleanupIndex]?.results||[]){
              if(expired.client_id)await notifyPrivateSession(env,expired.client_id);
            }
          }
          row = results.at(-1).results[0];
          if (!Number.isSafeInteger(row?.count) || row.count < 0) throw new Error('Exact listener count schema not initialized');
          // Both statuses were already reconciled at this transaction's
          // linearization point. Missing/mismatched status and real
          // transitions always retain the original path.
          // A9b: only a no-op disable with both zero statuses and no expired
          // rows may skip the legacy reconciliation. Real transitions still
          // pass through the original queue clearing and plugin event logic.
          const stableEmpty = emptyCheck && row.count === 0 &&
              row.plugin_count === 0 && row.has_listeners === 0 &&
              results.slice(0,-1).every(result=>result.meta?.changes===0);
          if (steadyCheck && (stableEmpty || ((body.enabled === true || (expiryOnly && results.slice(0,-1).every(result=>result.meta?.changes===0))) && row.count > 0 &&
              row.plugin_count === Math.min(row.count, 50) && row.has_listeners === 1))) {
            await armAfterJoin(row.count);
            await notifySession();
            return Response.json({ success: true, count: row.count }, { headers: { "Cache-Control": "no-store" } });
          }
        } else {
          if (body.enabled === true) {
            await listenerUpsert(env,clientId,now).run();
          } else {
            await env.DB.prepare("DELETE FROM radio_listeners WHERE client_id = ?").bind(clientId).run();
          }
          await env.DB.prepare("DELETE FROM radio_listeners WHERE last_seen < ?").bind(now - 45000).run();
          row = await env.DB.prepare("SELECT COUNT(*) AS count FROM radio_listeners WHERE last_seen >= ?").bind(now - 45000).first();
        }
        const count = Number(row?.count || 0);

        // Mennica Radio RuneLite: publikuj tylko anonimowe komunikaty o progach liczby słuchaczy.
        if (env.RADIO_HEARTBEAT_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        }
        if (env.RADIO_HEARTBEAT_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_status (id INTEGER PRIMARY KEY CHECK(id = 1), listener_count INTEGER NOT NULL DEFAULT 0)").run();
        }
        if (env.RADIO_HEARTBEAT_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_listener_events (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        }
        if (env.RADIO_HEARTBEAT_SCHEMA_READY !== "true") {
          await env.DB.prepare("INSERT OR IGNORE INTO radio_plugin_status (id, listener_count) VALUES (1, 0)").run();
        }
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
            let pluginEventInserted=false;
            // A returning browser can report a recent confirmed session instead of
            // an explicit power-on. This is an advisory suppression of ONE
            // join message only; it never changes actual count, queue or API.
            // Legacy clients without the optional hint retain all announcements.
            if (announcedCount > previousAnnouncedCount) {
              const quietResume = body.enabled === true && body.resume === true && !refreshOnly;
              for (let listenerCount = previousAnnouncedCount + 1 + Number(quietResume); listenerCount <= announcedCount; listenerCount++) {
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
                pluginEventInserted=true;
              }
              await env.DB.prepare("DELETE FROM radio_plugin_listener_events WHERE id < (SELECT id FROM radio_plugin_listener_events ORDER BY id DESC LIMIT 1 OFFSET 4999)").run();
            }

            // The end-of-party notice remains a standalone event because the listener count is zero.
            if (previousPluginCount > 0 && count === 0) {
              await env.DB.prepare("INSERT INTO radio_plugin_events (message, created_at) VALUES (?, ?)").bind("Imprezka dobiegla konca... :(", now).run();
              pluginEventInserted=true;
              await env.DB.prepare("DELETE FROM radio_plugin_events WHERE id < (SELECT id FROM radio_plugin_events ORDER BY id DESC LIMIT 1 OFFSET 4999)").run();
            }
            if(pluginEventInserted)await notifyPluginEvents(env,ctx);
          }
        }

        if (env.RADIO_HEARTBEAT_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_listener_status (id INTEGER PRIMARY KEY CHECK(id = 1), has_listeners INTEGER NOT NULL DEFAULT 1)").run();
        }
        if (env.RADIO_HEARTBEAT_SCHEMA_READY !== "true") {
          await env.DB.prepare("INSERT OR IGNORE INTO radio_listener_status (id, has_listeners) VALUES (1, 1)").run();
        }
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
        // Publish only observed count transitions or queue clearing, not every heartbeat.
        if(announcedCount!==previousAnnouncedCount||(count===0&&Number(previous?.has_listeners??1)===1)){
          if(typeof transport?.onChange==="function"){try{transport.onChange();}catch{}}
          else if(ctx&&env.REALTIME_ENABLED==="true"&&env.REALTIME_HUB&&typeof ctx.waitUntil==="function"){try{ctx.waitUntil(notifyRealtime(env,"radio"));}catch{}}
        }
        await armAfterJoin(count);
        await notifySession();
        return Response.json({ success: true, count }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udało się zaktualizować licznika słuchaczy: " + err.message }, { status: 500 });
      }
    }

  return null;
}

