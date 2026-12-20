import { notifyRealtime } from "../realtime/adapter.mjs";
import { cookieValue, toHex, sha256 } from "../auth.mjs";
export async function handleClueWallet(request,env,url,ensureRadioBanTables,ctx){
    // Clue chest wallet: browser-bound balance, capped at three skips.
    if (url.pathname === "/api/clue/balance" && request.method === "GET") {
      try {
        if (env.CLUE_WALLET_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS clue_skip_balances (token_hash TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)").run();
          await env.DB.prepare("ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0").run().catch(() => {});
        }
        let token = cookieValue(request, "__Host-clue_wallet");
        const fresh = !/^[a-f0-9]{64}$/.test(token);
        if (fresh) token = toHex(crypto.getRandomValues(new Uint8Array(32)));
        const tokenHash = await sha256(token);
        await env.DB.prepare("INSERT OR IGNORE INTO clue_skip_balances (token_hash, balance, updated_at) VALUES (?, 0, ?)").bind(tokenHash, Date.now()).run();
        const row = await env.DB.prepare("SELECT balance, hard_balance FROM clue_skip_balances WHERE token_hash = ?").bind(tokenHash).first();
        const headers = { "Cache-Control": "no-store" };
        if (fresh) headers["Set-Cookie"] = "__Host-clue_wallet=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000";
        return Response.json({ balance: Number(row?.balance || 0), hardBalance: Number(row?.hard_balance || 0) }, { headers });
      } catch (err) { return Response.json({ error: "Nie udało się pobrać skipów: " + String(err?.message || err) }, { status: 500 }); }
    }
    if (url.pathname === "/api/clue/draw" && request.method === "POST") {
      try {
        if (env.CLUE_WALLET_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS clue_skip_balances (token_hash TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)").run();
          await env.DB.prepare("ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0").run().catch(() => {});
        }
        const token = cookieValue(request, "__Host-clue_wallet");
        // Wallet musi być wcześniej zainicjalizowany przez /api/clue/balance.
        // Nie twórz nowego tokenu w trakcie losowania — unikamy wyścigu Set-Cookie,
        // który mógł przypisać nagrodę do innego tokenu niż zapisany w przeglądarce.
        if (!/^[a-f0-9]{64}$/.test(token)) return Response.json({ error: "Trwa inicjalizacja portfela. Odśwież saldo i spróbuj ponownie." }, { status: 409, headers: { "Cache-Control": "no-store" } });
        const tokenHash = await sha256(token);
        await env.DB.prepare("INSERT OR IGNORE INTO clue_skip_balances (token_hash, balance, updated_at) VALUES (?, 0, ?)").bind(tokenHash, Date.now()).run();
        const body = await request.json().catch(() => ({}));
        const hardChest = body.chest === "hard";
        const drawRange = hardChest ? 5 : 10;
        // Losowanie testowe: skrzynia podstawowa 1–10, hard 1–5.
        const limit = Math.floor(0x100000000 / drawRange) * drawRange;
        const value = new Uint32Array(1);
        do { crypto.getRandomValues(value); } while (value[0] >= limit);
        const number = (value[0] % drawRange) + 1;
        let awarded = false;
        const won = hardChest ? number === 5 : number === 7;
        if (won) {
          const result = hardChest
            ? await env.DB.prepare("UPDATE clue_skip_balances SET hard_balance = MIN(1, hard_balance + 1), updated_at = ? WHERE token_hash = ? AND hard_balance < 1").bind(Date.now(), tokenHash).run()
            : await env.DB.prepare("UPDATE clue_skip_balances SET balance = MIN(3, balance + 1), updated_at = ? WHERE token_hash = ? AND balance < 3").bind(Date.now(), tokenHash).run();
          awarded = Number(result.meta?.changes || 0) > 0;
        }
        const row = await env.DB.prepare("SELECT balance, hard_balance FROM clue_skip_balances WHERE token_hash = ?").bind(tokenHash).first();
        return Response.json({ success: true, number, won, awarded, balance: Number(row?.balance || 0), hardBalance: Number(row?.hard_balance || 0) }, { headers: { "Set-Cookie": "__Host-clue_wallet=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000", "Cache-Control": "no-store" } });
      } catch (err) { return Response.json({ error: "Nie udało się otworzyć skrzyni: " + String(err?.message || err) }, { status: 500 }); }
    }
    if (url.pathname === "/api/clue/use" && request.method === "POST") {
      try {
        const token = cookieValue(request, "__Host-clue_wallet");
        if (!/^[a-f0-9]{64}$/.test(token)) return Response.json({ error: "Nie masz dostępnego skipa." }, { status: 403 });
        const body = await request.json();
        const action = String(body.action || "");
        const source = String(body.source || "chest");
        if (source !== "chest") return Response.json({ error: "Nieprawidłowe źródło skipa." }, { status: 400 });
        if (action !== "remove" && action !== "skip") return Response.json({ error: "Nieznana operacja skipa." }, { status: 400 });
        const tokenHash = await sha256(token);
        if (env.CLUE_WALLET_SCHEMA_READY !== "true") {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS clue_skip_balances (token_hash TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)").run();
          await env.DB.prepare("ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0").run().catch(() => {});
        }
        const spendSkip = async () => {
          let result = await env.DB.prepare("UPDATE clue_skip_balances SET balance = balance - 1, updated_at = ? WHERE token_hash = ? AND balance > 0").bind(Date.now(), tokenHash).run();
          if (Number(result.meta?.changes || 0)) return "balance";
          result = await env.DB.prepare("UPDATE clue_skip_balances SET hard_balance = hard_balance - 1, updated_at = ? WHERE token_hash = ? AND hard_balance > 0").bind(Date.now(), tokenHash).run();
          return Number(result.meta?.changes || 0) ? "hard_balance" : "";
        };
        const refundSkip = async (column) => {
          const sql = column === "hard_balance"
            ? "UPDATE clue_skip_balances SET hard_balance = MIN(1, hard_balance + 1), updated_at = ? WHERE token_hash = ?"
            : "UPDATE clue_skip_balances SET balance = MIN(3, balance + 1), updated_at = ? WHERE token_hash = ?";
          await env.DB.prepare(sql).bind(Date.now(), tokenHash).run();
        };
        let queueId = 0, state = null, next = null;
        if (action === "remove") {
          queueId = Number(body.queueId);
          if (!Number.isSafeInteger(queueId) || queueId <= 0) return Response.json({ error: "Nieprawidłowy utwór." }, { status: 400 });
          const queued = await env.DB.prepare("SELECT id FROM radio_queue WHERE id = ? AND status = 'queued'").bind(queueId).first();
          if (!queued) return Response.json({ error: "Tego utworu nie ma już w kolejce." }, { status: 409 });
        } else {
          await ensureRadioBanTables();
          state = await env.DB.prepare("SELECT current_queue_id, video_id, started_at FROM radio_state WHERE id = 1").first();
          if (!state?.video_id) return Response.json({ error: "Nie ma aktualnie odtwarzanego utworu." }, { status: 409 });
          next = await env.DB.prepare("SELECT id, video_id FROM radio_queue WHERE status = 'queued' AND NOT EXISTS (SELECT 1 FROM radio_banned_tracks b WHERE b.video_id = radio_queue.video_id) ORDER BY COALESCE(queue_position, id) ASC, id ASC LIMIT 1").first();
        }
        const spentColumn = await spendSkip();
        if (!spentColumn) return Response.json({ error: "Nie masz dostępnego skipa." }, { status: 403 });
        if (action === "remove") {
          const removed = await env.DB.prepare("DELETE FROM radio_queue WHERE id = ? AND status = 'queued'").bind(queueId).run();
          if (!Number(removed.meta?.changes || 0)) {
            await refundSkip(spentColumn);
            return Response.json({ error: "Utwór zdążył zniknąć z kolejki. Skip nie został zużyty." }, { status: 409 });
          }
          await env.DB.prepare("DELETE FROM radio_queue_skip_votes WHERE queue_id = ?").bind(queueId).run();
        } else {
          const now = Date.now();
          const changed = await env.DB.prepare("UPDATE radio_state SET current_queue_id = ?, video_id = ?, started_at = ?, updated_at = ? WHERE id = 1 AND video_id = ? AND started_at = ?").bind(next?.id || null, next?.video_id || null, next ? now : null, now, state.video_id, state.started_at).run();
          if (!Number(changed.meta?.changes || 0)) {
            await refundSkip(spentColumn);
            return Response.json({ error: "Utwór zdążył się zmienić. Skip nie został zużyty." }, { status: 409 });
          }
          await env.DB.batch([
            env.DB.prepare("UPDATE radio_queue SET status = 'played' WHERE id = ?").bind(state.current_queue_id),
            env.DB.prepare("UPDATE radio_queue SET status = 'playing' WHERE id = ?").bind(next?.id || -1),
            env.DB.prepare("DELETE FROM radio_skip_votes"),
            env.DB.prepare("DELETE FROM radio_queue_skip_votes")
          ]);
        }
        // A successful spend changes the shared queue/playback. Never broadcast wallet data.
        if(ctx&&env.REALTIME_ENABLED==="true"&&env.REALTIME_HUB&&typeof ctx.waitUntil==="function"){
          try{ctx.waitUntil(notifyRealtime(env,"radio"));}catch{}
        }
        const row = await env.DB.prepare("SELECT balance, hard_balance FROM clue_skip_balances WHERE token_hash = ?").bind(tokenHash).first();
        return Response.json({ success: true, balance: Number(row?.balance || 0), hardBalance: Number(row?.hard_balance || 0) }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udało się wykorzystać skipa: " + String(err?.message || err) }, { status: 500 });
      }
    }

  return null;
}
