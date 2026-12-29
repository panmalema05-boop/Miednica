import { missingTable, missingColumn, readWithSchemaFallback } from "../storage/schema-read-fallback.mjs";
import { readClueWallet } from "../storage/clue-wallet.mjs";
import { cleanupRadioListeners, listenerCleanupStatements } from "../storage/radio-listener-expiry.mjs";
import { notifyRealtime, coalesceRadioPublic } from "../realtime/adapter.mjs";
import { cookieValue, sha256, isDJ } from "../auth.mjs";
import { pairedNick, pairedNickCookie } from "../storage/radio-paired-nick.mjs";
export async function handleRadioQueue(request,env,url,ensureRadioBanTables,fetchUpstream=fetch,ctx){
    function publishRadio(mutationId){
      if(!ctx||env.REALTIME_ENABLED!=="true"||!env.REALTIME_HUB||typeof ctx.waitUntil!=="function")return;
      try{ctx.waitUntil(notifyRealtime(env,"radio",mutationId));}catch{}
    }
    if (url.pathname === "/api/radio/reorder" && request.method === "POST") {
      if (!(await isDJ(request, env))) return Response.json({error:"Dostęp tylko dla administratora lub DJ."},{status:403});
      await ensureRadioBanTables();
      try {
        const {before, order} = await request.json();
        if (!Array.isArray(before) || !Array.isArray(order) || before.length < 2 || before.length > 30 || order.length !== before.length || !before.every(id=>Number.isSafeInteger(id)&&id>0) || new Set(before).size !== before.length || new Set(order).size !== order.length || !order.every(id=>before.includes(id))) return Response.json({error:"Nieprawidłowa kolejność."},{status:400});
        // One atomic statement: reject stale snapshots, preserve IDs, votes and playback.
        const visible = "SELECT id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position,id), id LIMIT 30";
        const cases = order.map((id,i)=>"WHEN "+id+" THEN "+i).join(" ");
        const sql = "UPDATE radio_queue SET queue_position = (SELECT MIN(COALESCE(queue_position,id)) FROM radio_queue WHERE status='queued') - "+order.length+" + CASE id "+cases+" END WHERE status='queued' AND id IN ("+order.join(",")+") AND (SELECT group_concat(id, ',') FROM ("+visible+")) = ?";
        const result = await env.DB.prepare(sql).bind(before.join(",")).run();
        if (Number(result.meta?.changes || 0) !== order.length) return Response.json({error:"Kolejka zmieniła się. Spróbuj ponownie.",...(env.R105_CONFLICT_CODES_ENABLED==="true"?{code:"QUEUE_CHANGED"}:{})},{status:409});
        const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
        publishRadio(mutationId);
        return Response.json({success:true,...(mutationId?{mutationId}:{})},{headers:{"Cache-Control":"no-store"}});
      } catch (error) { return Response.json({error:"Nie udało się zmienić kolejności."},{status:500}); }
    }
    // Mennica Radio: wspolna kolejka YouTube i zsynchronizowany stan utworu
    if (url.pathname === "/api/radio") {
      if (request.method !== "GET") await ensureRadioBanTables();
      if (request.method === "GET") {
        try {
          const publicSnapshot=await coalesceRadioPublic(env);
          const state = publicSnapshot?publicSnapshot.state:await env.DB.prepare(
            "SELECT s.current_queue_id, s.video_id, s.started_at, q.title, q.thumbnail_url, q.requested_by FROM radio_state s LEFT JOIN radio_queue q ON q.id = s.current_queue_id WHERE s.id = 1"
          ).first();
          const walletToken = cookieValue(request, "__Host-clue_wallet");
          let clueSkipBalance = 0, clueStandardSkipBalance = 0, clueHardSkipBalance = 0;
          if (/^[a-f0-9]{64}$/.test(walletToken)) {
            const wallet = await readClueWallet(env, await sha256(walletToken));
            clueStandardSkipBalance = Number(wallet?.balance || 0); clueHardSkipBalance = Number(wallet?.hard_balance || 0); clueSkipBalance = clueStandardSkipBalance + clueHardSkipBalance;
          }
          const clientId = String(url.searchParams.get("clientId") || "");
          const identity=await pairedNick(env,request,clientId);
          const responseHeaders={"Cache-Control":"no-store",...(identity.nick?{"Set-Cookie":pairedNickCookie(identity.id)}:{})};
          let queue, combinedOwnVote=null, combinedVotes=false;
          if(publicSnapshot){
            const ids=publicSnapshot.queue.map(q=>q.id);
            // Only private votes of this request's client ID; never share
            // this result with the public Durable Object or other clients.
            let own;
            if(env.RADIO_PRIVATE_VOTES_COMBINED==="true"&&ids.length&&state?.video_id&&/^[a-zA-Z0-9_-]{12,80}$/.test(clientId)){
              try{
                own=await env.DB.prepare("SELECT queue_id,0 AS kind FROM radio_queue_skip_votes WHERE client_id = ? AND queue_id IN ("+ids.map(()=>"?").join(",")+") UNION ALL SELECT NULL AS queue_id,1 AS kind FROM radio_skip_votes WHERE client_id = ? AND video_id = ? AND started_at = ?").bind(clientId,...ids,clientId,state.video_id,state.started_at).all();
                combinedOwnVote=own.results.some(row=>row.kind===1);
                combinedVotes=true;
              }catch(error){
                // If a legacy schema lost the track vote table, preserve
                // the later legacy repair path. Do not retry quota errors.
                if(!missingTable(error,["radio_skip_votes"]))throw error;
              }
            }
            if(!own)own=ids.length?await env.DB.prepare("SELECT queue_id FROM radio_queue_skip_votes WHERE client_id = ? AND queue_id IN ("+ids.map(()=>"?").join(",")+")").bind(clientId,...ids).all():{results:[]};
            const ownIds=new Set(own.results.filter(row=>row.kind!==1).map(row=>row.queue_id));
            queue=publicSnapshot.queue.map(q=>({...q,skipVotedByMe:ownIds.has(q.id)?1:0}));
          }else{
          const { results } = await readWithSchemaFallback(
            ()=>env.DB.prepare(
            "SELECT q.id, q.video_id AS videoId, q.title, q.thumbnail_url AS thumbnailUrl, q.requested_by AS requestedBy, q.created_at AS createdAt, (SELECT COUNT(*) FROM radio_queue_skip_votes v WHERE v.queue_id = q.id) AS skipVoteCount, EXISTS(SELECT 1 FROM radio_queue_skip_votes v WHERE v.queue_id = q.id AND v.client_id = ?) AS skipVotedByMe FROM radio_queue q WHERE q.status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = q.video_id) ORDER BY COALESCE(q.queue_position, q.id) ASC, q.id ASC LIMIT 30"
          ).bind(clientId).all(),
            e=>missingTable(e,["radio_queue_skip_votes","radio_banned_tracks"])||missingColumn(e,["queue_position"]),
            async()=>{
              await ensureRadioBanTables();
              await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_queue_skip_votes (client_id TEXT NOT NULL, queue_id INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, queue_id))").run();
              await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_radio_queue_skip_votes_queue ON radio_queue_skip_votes(queue_id)").run();
            }
          );
          queue=results;
          }
          let now, listeners;
          const steadySnapshot = env.RADIO_SNAPSHOT_STEADY_READY === "true" &&
            env.RADIO_HEARTBEAT_SCHEMA_READY === "true" &&
            env.RADIO_SNAPSHOT_EXACT_COUNT_READY === "true" &&
            env.RADIO_EXACT_COUNT_SCHEMA_READY === "true";
          if (env.RADIO_SNAPSHOT_EXACT_COUNT_READY === "true" && env.RADIO_EXACT_COUNT_SCHEMA_READY === "true") {
            now = Date.now();
            const results = await env.DB.batch([
              ...listenerCleanupStatements(env, now - 45000),
              env.DB.prepare(steadySnapshot
                ? "SELECT count, (SELECT has_listeners FROM radio_listener_status WHERE id=1) AS has_listeners FROM radio_listener_exact_count WHERE id=1"
                : "SELECT count FROM radio_listener_exact_count WHERE id = 1")
            ]);
            listeners = results.at(-1).results[0];
            if (!Number.isSafeInteger(listeners?.count) || listeners.count < 0) throw new Error("Exact listener count schema not initialized");
          } else {
            await cleanupRadioListeners(env, Date.now() - 45000);
            now = Date.now();
            listeners = await env.DB.prepare("SELECT COUNT(*) AS count FROM radio_listeners WHERE last_seen >= ?").bind(now - 45000).first();
          }
          const listenerCount = Number(listeners?.count || 0);
          // The exact count and party status were already consistent in the
          // same atomic cleanup/read transaction. Only stable nonempty state
          // may bypass the otherwise redundant read and no-op UPDATE.
          // A9b: if the exact count and party status already agree that
          // the radio is empty, the subsequent UPDATE would be a no-op.
          // Require empty public state/queue too, to retain reconciliation
          // on inconsistent snapshots, missing status or final departure.
          const stableEmpty = env.RADIO_EMPTY_STEADY_READY==="true" &&
            listenerCount===0 && listeners?.has_listeners===0 && !state?.video_id && queue.length===0;
          if (!(steadySnapshot && ((listenerCount > 0 && listeners.has_listeners === 1) || stableEmpty))) {
            const readStatus = ()=>env.DB.prepare("SELECT has_listeners FROM radio_listener_status WHERE id = 1").first();
            let previous;
            try { previous = await readStatus(); }
            catch(error) { if(!missingTable(error,["radio_listener_status"])) throw error; }
            if (!previous) {
              await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_listener_status (id INTEGER PRIMARY KEY CHECK(id = 1), has_listeners INTEGER NOT NULL DEFAULT 1)").run();
              await env.DB.prepare("INSERT OR IGNORE INTO radio_listener_status (id, has_listeners) VALUES (1, 1)").run();
              previous = await readStatus();
            }
            if (listenerCount === 0 && Number(previous?.has_listeners ?? 1) === 1) {
              await env.DB.batch([
                env.DB.prepare("DELETE FROM radio_queue"),
                env.DB.prepare("UPDATE radio_state SET current_queue_id = NULL, video_id = NULL, started_at = NULL, updated_at = ? WHERE id = 1").bind(now)
              ]);
              await env.DB.prepare("DELETE FROM radio_skip_votes").run().catch(() => {});
              await env.DB.prepare("DELETE FROM radio_queue_skip_votes").run().catch(() => {});
            }
            // Keep the update atomic, but avoid rewriting an unchanged status.
            await env.DB.prepare("UPDATE radio_listener_status SET has_listeners = ? WHERE id = 1 AND has_listeners IS NOT ?").bind(listenerCount > 0 ? 1 : 0, listenerCount > 0 ? 1 : 0).run();
            if (listenerCount === 0 && Number(previous?.has_listeners ?? 1) === 1) {
              publishRadio();
              return Response.json({ state: null, queue: [], listenerCount: 0, skipVoteCount: 0, skipVotedByMe: false, clueSkipBalance, clueStandardSkipBalance, clueHardSkipBalance, ...(identity.nick?{pairedNick:identity.nick}:{}), serverNow: now }, {
                headers: responseHeaders
              });
            }
          }
          let skipVotes = null, ownVote = null;
          try {
            skipVotes = publicSnapshot?publicSnapshot.skipVotes:state?.video_id ? await env.DB.prepare("SELECT COUNT(*) AS count FROM radio_skip_votes WHERE video_id = ? AND started_at = ?").bind(state.video_id, state.started_at).first() : null;
            ownVote = combinedVotes ? combinedOwnVote : state?.video_id && /^[a-zA-Z0-9_-]{12,80}$/.test(clientId) ? await env.DB.prepare("SELECT 1 AS voted FROM radio_skip_votes WHERE client_id = ? AND video_id = ? AND started_at = ?").bind(clientId, state.video_id, state.started_at).first() : null;
          } catch (voteError) {
            if (!/no such table:\s*radio_skip_votes/i.test(String(voteError?.message || voteError))) throw voteError;
            await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_skip_votes (client_id TEXT NOT NULL, video_id TEXT NOT NULL, started_at INTEGER NOT NULL, voted_at INTEGER NOT NULL, PRIMARY KEY (client_id, video_id, started_at))").run();
            await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_radio_skip_votes_track ON radio_skip_votes(video_id, started_at)").run();
          }
          return Response.json({ state: state || null, queue, listenerCount: Number(listeners?.count || 0), skipVoteCount: Number(skipVotes?.count || 0), skipVotedByMe: !!ownVote, clueSkipBalance, clueStandardSkipBalance, clueHardSkipBalance, ...(identity.nick?{pairedNick:identity.nick}:{}), serverNow: now }, {
            headers: responseHeaders
          });
        } catch (err) {
          return Response.json({ error: "Nie udalo sie pobrac radia: " + err.message }, { status: 500 });
        }
      }

      if (request.method === "POST") {
        try {
          const body = await request.json();
          const rawUrl = String(body.url || "").trim();
          const identity=await pairedNick(env,request,body.clientId);
          const requestedBy = identity.nick || String(body.requestedBy || "").trim().replace(/[<>]/g, "").replace(/\s+/g, " ").slice(0, 20);
          if (!identity.nick && requestedBy.length < 2) return Response.json({ error: "Podaj nick (od 2 do 20 znakow), aby dodac utwor." }, { status: 400 });
          let videoId = "";
          try {
            const parsed = new URL(rawUrl);
            if (parsed.hostname === "youtu.be" || parsed.hostname.endsWith(".youtu.be")) videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
            else if (parsed.hostname === "youtube.com" || parsed.hostname.endsWith(".youtube.com") || parsed.hostname === "m.youtube.com") {
              videoId = parsed.searchParams.get("v") || (parsed.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/) || [])[1] || "";
            }
          } catch (_) {}
          if (!/^[\w-]{11}$/.test(videoId)) return Response.json({ error: "Wklej prawidlowy link do filmu YouTube." }, { status: 400 });

          const now = Date.now();

          const bannedTrack = await env.DB.prepare("SELECT video_id FROM radio_banned_tracks WHERE video_id = ?").bind(videoId).first();
          if (bannedTrack) return Response.json({ error: "Ten utwór jest zablokowany i nie można go dodać do kolejki." }, { status: 403, headers: { "Cache-Control": "no-store" } });
          const duplicate = await env.DB.prepare(
            "SELECT id FROM radio_queue WHERE video_id = ? AND status IN ('queued','playing')"
          ).bind(videoId).first();
          if (duplicate) return Response.json({ error: "Ten utwor jest juz w radiu lub kolejce.", ...(env.R105_CONFLICT_CODES_ENABLED==="true"?{code:"DUPLICATE_TRACK"}:{}) }, { status: 409 });

          const oembedUrl = "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + videoId);
          const metaRes = await fetchUpstream(oembedUrl);
          if (!metaRes.ok) return Response.json({ error: "YouTube nie udostepnia tego filmu. Sprawdz link lub ustawienia prywatnosci." }, { status: 422 });
          const meta = await metaRes.json();
          const title = String(meta.title || "Utwor YouTube").slice(0, 180);
          const thumbnail = String(meta.thumbnail_url || "").startsWith("https://") ? meta.thumbnail_url : null;

          const inserted = await env.DB.prepare(
            "INSERT INTO radio_queue (video_id, title, thumbnail_url, requested_by, status, created_at) SELECT ?, ?, ?, ?, 'queued', ? WHERE NOT EXISTS (SELECT 1 FROM radio_banned_tracks WHERE video_id = ?)"
          ).bind(videoId, title, thumbnail, requestedBy, now, videoId).run();
          if (!Number(inserted.meta?.changes || 0)) return Response.json({ error: "Ten utwór jest zablokowany i nie można go dodać do kolejki." }, { status: 403, headers: { "Cache-Control": "no-store" } });
          const current = await env.DB.prepare("SELECT video_id FROM radio_state WHERE id = 1").first();
          if (!current?.video_id) {
            const first = await env.DB.prepare("SELECT id, video_id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position, id) ASC, id ASC LIMIT 1").first();
            if (first) {
              await env.DB.batch([
                env.DB.prepare("UPDATE radio_queue SET status = 'playing' WHERE id = ? AND status = 'queued'").bind(first.id),
                env.DB.prepare("UPDATE radio_state SET current_queue_id = ?, video_id = ?, started_at = ?, updated_at = ? WHERE id = 1 AND video_id IS NULL").bind(first.id, first.video_id, now, now)
              ]);
            }
          }
          const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
          publishRadio(mutationId);
          return Response.json({ success: true, title, videoId, ...(mutationId?{mutationId}:{}) }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json({ error: "Nie udalo sie dodac utworu: " + err.message }, { status: 500 });
        }
      }

      return Response.json({ error: "Metoda niedozwolona." }, { status: 405 });
    }

    // Automatyczne przejscie po zdarzeniu ENDED; expectedStartedAt zabezpiecza przed starymi klientami.
    if (url.pathname === "/api/radio/advance" && request.method === "POST") {
      await ensureRadioBanTables();
      try {
        const body = await request.json();
        const expectedVideoId = String(body.videoId || "");
        const expectedStartedAt = Number(body.startedAt);
        const state = await env.DB.prepare("SELECT current_queue_id, video_id, started_at FROM radio_state WHERE id = 1").first();
        if (!state?.video_id || state.video_id !== expectedVideoId || Number(state.started_at) !== expectedStartedAt) {
          return Response.json({ success: false, stale: true, ...(env.R105_CONFLICT_CODES_ENABLED==="true"?{code:"STALE_TRACK"}:{}) }, { status: 409 });
        }
        // Short tracks can end immediately; the track identity and conditional update prevent stale advances.
        const next = await env.DB.prepare("SELECT id, video_id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position, id) ASC, id ASC LIMIT 1").first();
        const now = Date.now();
        const changed = await env.DB.prepare("UPDATE radio_state SET current_queue_id = ?, video_id = ?, started_at = ?, updated_at = ? WHERE id = 1 AND video_id = ? AND started_at = ?").bind(next?.id || null, next?.video_id || null, next ? now : null, now, expectedVideoId, expectedStartedAt).run();
        if (Number(changed.meta?.changes || 0) === 0) return Response.json({ success: false, stale: true, ...(env.R105_CONFLICT_CODES_ENABLED==="true"?{code:"STALE_TRACK"}:{}) }, { status: 409 });
        await env.DB.batch([
          env.DB.prepare("UPDATE radio_queue SET status = 'played' WHERE id = ?").bind(state.current_queue_id),
          env.DB.prepare("UPDATE radio_queue SET status = 'playing' WHERE id = ?").bind(next?.id || -1)
        ]);
        const mutationId=env.R103_RADIO_MUTATION_IDS_ENABLED==="true"?crypto.randomUUID().replace(/-/g,""):undefined;
        publishRadio(mutationId);
        return Response.json({ success: true, ...(mutationId?{mutationId}:{}) }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udalo sie zmienic utworu: " + err.message }, { status: 500 });
      }
    }

  return null;
}

