import { isAdmin } from "../auth.mjs";
import { pairedChatNick } from "../storage/chat-identity.mjs";
import { notifyRealtime } from "../realtime/adapter.mjs";
export async function handleChat(request,env,url,ctx){
    function publishChat(){
      if(!ctx || env.REALTIME_ENABLED!=="true" || !env.REALTIME_HUB || typeof ctx.waitUntil!=="function")return;
      try{ctx.waitUntil(notifyRealtime(env,"chat"));}catch{}
    }
    // 3. CZAT OSRS: historia publiczna, wysyłanie dla administratora lub sparowanego gracza
    if (url.pathname === "/api/chat") {
      if (request.method === "GET") {
        try {
          const { results } = await env.DB.prepare(
            "SELECT id, username, content, created_at FROM messages ORDER BY id DESC LIMIT 40"
          ).all();
          // Keep the public history array unchanged. Per-browser identity is
          // returned only in a no-store response header, never in the messages.
          const nick = await pairedChatNick(env, request).catch(() => null);
          const headers = { "Cache-Control": "no-store", "Vary": "Cookie" };
          if (nick) headers["X-Mennica-Chat-Nick"] = nick;
          return Response.json(results.reverse(), { headers });
        } catch (err) {
          return Response.json({ error: "Nie udało się pobrać wiadomości: " + err.message }, { status: 500 });
        }
      }

      if (request.method === "DELETE") {
        try {
          if (!(await isAdmin(request, env))) {
            return Response.json({ error: "Sesja administratora wygasła. Zaloguj się ponownie." }, { status: 401 });
          }
          const body = await request.json();
          if (body.all === true) {
            await env.DB.prepare("DELETE FROM messages").run();
            publishChat();
            return Response.json({ success: true, deleted: "all" }, { headers: { "Cache-Control": "no-store" } });
          }
          const id = Number(body.id);
          if (!Number.isInteger(id) || id <= 0) {
            return Response.json({ error: "Nieprawidłowe ID wiadomości." }, { status: 400 });
          }
          const result = await env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(id).run();
          if (!result.meta?.changes) return Response.json({ error: "Wiadomość nie istnieje." }, { status: 404 });
          publishChat();
          return Response.json({ success: true, deleted: id }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json({ error: "Błąd usuwania wiadomości: " + err.message }, { status: 500 });
        }
      }

      if (request.method === "POST") {
        try {
          const origin = request.headers.get("Origin");
          if (origin && origin !== url.origin) {
            return Response.json({ error: "Niedozwolone źródło wiadomości." }, { status: 403 });
          }
          const admin = await isAdmin(request, env);
          const nick = await pairedChatNick(env, request);
          if (!admin && !nick) {
            return Response.json({ error: "Sparuj stronę z RuneLite lub zaloguj się jako administrator." }, { status: 401 });
          }

          const body = await request.json();
          // Explicit mode prevents silently posting as another identity if an
          // administrator session expires or the paired account changes.
          const asAdmin = body.asAdmin === true || (body.asAdmin !== false && admin);
          if ((asAdmin && !admin) || (!asAdmin && !nick)) {
            return Response.json({ error: "Sesja wygasła. Połącz stronę lub zaloguj się ponownie." }, { status: 401 });
          }
          if (!asAdmin && body.expectedNick != null && body.expectedNick !== nick) {
            return Response.json({ error: "Nick został zmieniony. Spróbuj ponownie." }, { status: 409 });
          }
          const username = asAdmin ? "30zl" : nick;
          const actor = asAdmin ? "admin" : "paired:" + nick.replace(/[_ ]+/g, " ").toLowerCase();
          const cleanText = String(body.content || "").trim();
          if (!cleanText || cleanText.length > 140) {
            return Response.json({ error: "Wiadomość musi mieć od 1 do 140 znaków." }, { status: 400 });
          }

          // One atomic check+insert prevents concurrent requests bypassing
          // the existing three-second limit. Each paired nick has its own limit.
          const inserted = await env.DB.prepare(
            "INSERT INTO messages (discord_id, username, content) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM messages WHERE discord_id = ? AND created_at >= datetime('now', '-3 seconds'))"
          ).bind(actor, username, cleanText, actor).run();
          if (!inserted.meta?.changes) {
            return Response.json({ error: "Piszesz za szybko! Odczekaj 3 sekundy." }, { status: 429 });
          }

          publishChat();
          return Response.json({ success: true }, {
            headers: { "Cache-Control": "no-store" }
          });
        } catch (err) {
          return Response.json({ error: "Błąd zapisu wiadomości: " + err.message }, { status: 500 });
        }
      }

      return Response.json({ error: "Metoda niedozwolona." }, { status: 405 });
    }


  return null;
}
