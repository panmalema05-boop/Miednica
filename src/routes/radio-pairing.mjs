import { notifyPluginRadioSessions, invalidateAchievementReporters } from "../realtime/adapter.mjs";
import { cleanupRadioListeners, listenerCleanupStatements } from "../storage/radio-listener-expiry.mjs";
import { sha256 } from "../auth.mjs";
import { ensureChatSessionTable, newChatSession } from "../storage/chat-identity.mjs";
import { gameNick, ensurePairedNickTables, storePairedNick, pairedNickCookie } from "../storage/radio-paired-nick.mjs";
export async function handleRadioPairing(request,env,url){
    // Revocation uses the secret token, never a browser-supplied nickname.
    if (url.pathname === "/api/radio/plugin/pair/revoke" && request.method === "POST") {
      try {
        const {token} = await request.json();
        if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,60}$/.test(token))
          return Response.json({error:"Invalid pairing token."},{status:400,headers:{"Cache-Control":"no-store"}});
        await ensurePairedNickTables(env);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_pair_requests (code_hash TEXT PRIMARY KEY, token_hash TEXT NOT NULL, confirmed_client_id TEXT, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)").run();
        const hash=await sha256(token);
        await ensureChatSessionTable(env);
        await env.DB.batch([
          env.DB.prepare("DELETE FROM chat_browser_sessions WHERE pairing_token_hash=?").bind(hash),
          env.DB.prepare("INSERT OR IGNORE INTO radio_plugin_revocations (token_hash, revoked_at) VALUES (?,?)").bind(hash,Date.now()),
          env.DB.prepare("DELETE FROM radio_plugin_pair_requests WHERE token_hash=?").bind(hash),
          env.DB.prepare("DELETE FROM radio_plugin_pairings WHERE token_hash=?").bind(hash),
          env.DB.prepare("DELETE FROM radio_plugin_nicks WHERE token_hash=?").bind(hash)
        ]);
        await notifyPluginRadioSessions(env,hash);
        await invalidateAchievementReporters(env,hash);
        return Response.json({success:true},{headers:{"Cache-Control":"no-store"}});
      } catch (_) {
        return Response.json({error:"Could not revoke pairing."},{status:500,headers:{"Cache-Control":"no-store"}});
      }
    }

    // Pair RuneLite with the active browser listener session.
    if (url.pathname === "/api/radio/plugin/pair/start" && request.method === "POST") {
      try {
        const body = await request.json();
        const code = String(body.code || "");
        const tokenHash = String(body.tokenHash || "");
        const nick = gameNick(body.nick);
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(code) || !/^[a-f0-9]{64}$/.test(tokenHash)) {
          return Response.json({ error: "Invalid pairing request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_pair_requests (code_hash TEXT PRIMARY KEY, token_hash TEXT NOT NULL, confirmed_client_id TEXT, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)").run();
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_pairings (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        await ensurePairedNickTables(env);
        const now = Date.now();
        await env.DB.prepare("DELETE FROM radio_plugin_pair_requests WHERE expires_at <= ?").bind(now).run();
        const inserted=await env.DB.prepare("INSERT INTO radio_plugin_pair_requests (code_hash, token_hash, confirmed_client_id, expires_at, created_at) SELECT ?, ?, NULL, ?, ? WHERE NOT EXISTS (SELECT 1 FROM radio_plugin_revocations WHERE token_hash=?)").bind(await sha256(code), tokenHash, now + 300000, now,tokenHash).run();
        if(!inserted.meta?.changes) return Response.json({error:"Pairing revoked."},{status:410,headers:{"Cache-Control":"no-store"}});
        if(nick)await storePairedNick(env,tokenHash,nick);
        return Response.json({ success: true, expiresAt: now + 300000 }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Could not start RuneLite pairing." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    if (url.pathname === "/api/radio/plugin/pair/confirm" && request.method === "POST") {
      try {
        const origin = request.headers.get("Origin") || "";
        if (!origin || origin !== url.origin) {
          return Response.json({ error: "Pairing must be confirmed from the Mennica website." }, { status: 403, headers: { "Cache-Control": "no-store" } });
        }
        const body = await request.json();
        const code = String(body.code || "");
        const clientId = String(body.clientId || "");
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(code) || !/^[a-zA-Z0-9_-]{12,80}$/.test(clientId)) {
          return Response.json({ error: "Invalid pairing confirmation." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        const now = Date.now();
        const codeHash = await sha256(code);
        const pairing = await env.DB.prepare("SELECT token_hash FROM radio_plugin_pair_requests WHERE code_hash = ? AND expires_at > ?").bind(codeHash, now).first();
        if (!pairing) {
          return Response.json({ error: "Pairing code expired. Start the connection again in RuneLite." }, { status: 410, headers: { "Cache-Control": "no-store" } });
        }
        await ensurePairedNickTables(env);
        await ensureChatSessionTable(env);
        const chatSession=await newChatSession(now);
        const confirmed=await env.DB.batch([
          env.DB.prepare("UPDATE radio_plugin_pair_requests SET confirmed_client_id=? WHERE code_hash=? AND expires_at>? AND confirmed_client_id IS NULL AND NOT EXISTS (SELECT 1 FROM radio_plugin_pairings WHERE token_hash=radio_plugin_pair_requests.token_hash) AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations WHERE token_hash=radio_plugin_pair_requests.token_hash)").bind(clientId,codeHash,now),
          env.DB.prepare("INSERT INTO radio_plugin_pairings (token_hash,client_id,created_at) SELECT token_hash,confirmed_client_id,? FROM radio_plugin_pair_requests WHERE changes()=1 AND code_hash=? AND expires_at>? AND confirmed_client_id=? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations WHERE token_hash=radio_plugin_pair_requests.token_hash) ON CONFLICT(token_hash) DO NOTHING").bind(now,codeHash,now,clientId),
          env.DB.prepare("DELETE FROM radio_plugin_nicks WHERE token_hash IN (SELECT token_hash FROM radio_plugin_pairings WHERE client_id=? AND token_hash<>?) AND EXISTS (SELECT 1 FROM radio_plugin_pairings WHERE client_id=? AND token_hash=? AND created_at=?)").bind(clientId,pairing.token_hash,clientId,pairing.token_hash,now),
          env.DB.prepare("DELETE FROM radio_plugin_pairings WHERE client_id=? AND token_hash<>? AND EXISTS (SELECT 1 FROM radio_plugin_pairings WHERE client_id=? AND token_hash=? AND created_at=?)").bind(clientId,pairing.token_hash,clientId,pairing.token_hash,now),
          // Only the newly confirmed pairing may receive a chat session. The
          // radio client ID alone (including its legacy cookie) is not proof.
          env.DB.prepare("INSERT INTO chat_browser_sessions (session_hash,pairing_token_hash,expires_at) SELECT ?,p.token_hash,? FROM radio_plugin_pairings p WHERE p.token_hash=? AND p.client_id=? AND p.created_at=? AND NOT EXISTS (SELECT 1 FROM radio_plugin_revocations r WHERE r.token_hash=p.token_hash) ON CONFLICT(pairing_token_hash) DO NOTHING").bind(chatSession.hash,chatSession.expiresAt,pairing.token_hash,clientId,now),
          env.DB.prepare("DELETE FROM chat_browser_sessions WHERE expires_at<=? OR NOT EXISTS (SELECT 1 FROM radio_plugin_pairings p WHERE p.token_hash=chat_browser_sessions.pairing_token_hash)").bind(now),
        ]);
        if(!confirmed[0].meta?.changes || !confirmed[1].meta?.changes || !confirmed[4].meta?.changes) return Response.json({error:"Pairing already confirmed or expired."},{status:410,headers:{"Cache-Control":"no-store"}});
        await notifyPluginRadioSessions(env);
        await invalidateAchievementReporters(env,null,clientId,pairing.token_hash);
        const headers = new Headers({ "Cache-Control": "no-store" });
        headers.append("Set-Cookie", pairedNickCookie(clientId));
        headers.append("Set-Cookie", chatSession.cookie);
        return Response.json({ success: true }, { headers });
      } catch (err) {
        return Response.json({ error: "Could not confirm RuneLite pairing." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    if (url.pathname === "/api/radio/plugin/pair/status" && request.method === "GET") {
      try {
        const codeHash = String(url.searchParams.get("codeHash") || "");
        if (!/^[a-f0-9]{64}$/.test(codeHash)) return Response.json({ error: "Invalid pairing request." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        const now = Date.now();
        const pairing = await env.DB.prepare("SELECT confirmed_client_id, expires_at FROM radio_plugin_pair_requests WHERE code_hash = ?").bind(codeHash).first();
        if (!pairing || Number(pairing.expires_at) <= now) {
          await env.DB.prepare("DELETE FROM radio_plugin_pair_requests WHERE code_hash = ?").bind(codeHash).run();
          return Response.json({ expired: true }, { status: 410, headers: { "Cache-Control": "no-store" } });
        }
        if (!pairing.confirmed_client_id) return Response.json({ confirmed: false }, { headers: { "Cache-Control": "no-store" } });
        await env.DB.prepare("DELETE FROM radio_plugin_pair_requests WHERE code_hash = ?").bind(codeHash).run();
        return Response.json({ confirmed: true }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Could not check RuneLite pairing." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // RuneLite checks whether its paired browser profile currently has an active radio listener.
    if (url.pathname === "/api/radio/plugin/status" && request.method === "POST") {
      try {
        const body = await request.json();
        const token = String(body.token || "");
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
          return Response.json({ paired: false, active: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        if(env.RADIO_PAIRING_SCHEMA_READY!=="true") await env.DB.prepare("CREATE TABLE IF NOT EXISTS radio_plugin_pairings (token_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
        const tokenHash=await sha256(token);
        const pairing = await env.DB.prepare("SELECT client_id FROM radio_plugin_pairings WHERE token_hash = ?").bind(tokenHash).first();
        if (!pairing) return Response.json({ paired: false, active: false }, { headers: { "Cache-Control": "no-store" } });
        const nick=gameNick(body.nick);
        if(nick){await ensurePairedNickTables(env);await storePairedNick(env,tokenHash,nick);}
        const now = Date.now();
        if(env.RADIO_PLUGIN_STATUS_ATOMIC_READY==="true" && env.RADIO_PAIRING_SCHEMA_READY==="true"){
          // Preserve cleanup, exact cutoff and the absent-state response. No
          // caching of pairing identity, nick, presence or current track.
          const results=await env.DB.batch([
            ...listenerCleanupStatements(env,now-45000),
            env.DB.prepare("SELECT EXISTS(SELECT 1 FROM radio_listeners WHERE client_id=? AND last_seen>=?) AS active, s.video_id AS videoId, s.started_at AS startedAt FROM (SELECT 1) AS singleton LEFT JOIN radio_state s ON s.id=1").bind(pairing.client_id,now-45000)
          ]);
          const row=results.at(-1).results[0];
          return Response.json({paired:true,active:Number(row.active)===1,videoId:row.videoId||null,startedAt:row.startedAt||null},{headers:{"Cache-Control":"no-store"}});
        }
        await cleanupRadioListeners(env, now - 45000);
        const listener = await env.DB.prepare("SELECT client_id FROM radio_listeners WHERE client_id = ? AND last_seen >= ?").bind(pairing.client_id, now - 45000).first();
        const current = await env.DB.prepare("SELECT video_id, started_at FROM radio_state WHERE id = 1").first();
        return Response.json({
          paired: true,
          active: !!listener,
          videoId: current?.video_id || null,
          startedAt: current?.started_at || null
        }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ paired: false, active: false }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

  return null;
}
