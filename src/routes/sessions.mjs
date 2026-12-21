import { SESSION_COOKIE, DJ_SESSION_COOKIE, toHex, hashPassword, sha256, cookieValue, isAdmin, sessionCookie } from "../auth.mjs";
import { notifyAuthStatus } from "../realtime/adapter.mjs";
export async function handleSessions(request,env,url,ctx){
    function publishAuthChange(){
      if(env.AUTH_STATUS_EVENTS_ENABLED!=="true"||env.REALTIME_ENABLED!=="true"||typeof ctx?.waitUntil!=="function")return;
      try{ctx.waitUntil(notifyAuthStatus(env));}catch{}
    }
    // Konfiguracja pierwszego hasla i logowanie. Pierwsze haslo ustawia wlasciciel po wdrozeniu.
    if (url.pathname === "/api/admin/login" && request.method === "POST") {
      try {
        const body = await request.json();
        const password = String(body.password || "");
        if (password.length < 12 || password.length > 200) return Response.json({ error: "Haslo musi miec od 12 do 200 znakow." }, { status: 400 });
        let credential = await env.DB.prepare("SELECT salt, password_hash FROM admin_credentials WHERE id = 1").first();
        if (!credential) {
          const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
          const passwordHash = await hashPassword(password, salt);
          await env.DB.prepare("INSERT OR IGNORE INTO admin_credentials (id, salt, password_hash, created_at) VALUES (1, ?, ?, ?)").bind(salt, passwordHash, Date.now()).run();
          credential = await env.DB.prepare("SELECT salt, password_hash FROM admin_credentials WHERE id = 1").first();
        }
        const candidate = await hashPassword(password, credential.salt);
        if (candidate !== credential.password_hash) return Response.json({ error: "Nieprawidlowe haslo administratora." }, { status: 401 });
        const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
        const tokenHash = await sha256(token);
        const expires = Date.now() + 12 * 60 * 60 * 1000;
        await env.DB.prepare("INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)").bind(tokenHash, expires).run();
        return Response.json({ success: true, message: "Zalogowano." }, { headers: { "Set-Cookie": sessionCookie(token), "Cache-Control": "no-store" } });
      } catch (err) { return Response.json({ error: "Blad logowania: " + err.message }, { status: 500 }); }
    }
    if (url.pathname === "/api/admin/logout" && request.method === "POST") {
      const token = cookieValue(request, SESSION_COOKIE);
      if (token) {const result=await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(await sha256(token)).run();if(result.meta?.changes)publishAuthChange();}
      return Response.json({ success: true }, { headers: { "Set-Cookie": sessionCookie("", 0), "Cache-Control": "no-store" } });
    }

    // Osobne konto DJ: ustawiane wyłącznie przez administratora.
    if (url.pathname === "/api/admin/dj-password" && request.method === "POST") {
      if (!(await isAdmin(request, env))) return Response.json({ error: "Tylko administrator może ustawić hasło DJ." }, { status: 401 });
      try {
        const password = String((await request.json()).password || "");
        if (password.length < 3 || password.length > 200) return Response.json({ error: "Hasło DJ musi mieć od 3 do 200 znaków." }, { status: 400 });
        const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
        const passwordHash = await hashPassword(password, salt);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS dj_credentials (id INTEGER PRIMARY KEY CHECK(id = 1), salt TEXT NOT NULL, password_hash TEXT NOT NULL, updated_at INTEGER NOT NULL)").run();
        await env.DB.prepare("INSERT INTO dj_credentials (id, salt, password_hash, updated_at) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET salt = excluded.salt, password_hash = excluded.password_hash, updated_at = excluded.updated_at").bind(salt, passwordHash, Date.now()).run();
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS dj_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)").run();
        await env.DB.prepare("DELETE FROM dj_sessions").run();
        publishAuthChange();
        return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) { return Response.json({ error: "Nie udało się ustawić hasła DJ: " + err.message }, { status: 500 }); }
    }
    if (url.pathname === "/api/dj/login" && request.method === "POST") {
      try {
        const password = String((await request.json()).password || "");
        if (password.length < 1 || password.length > 200) return Response.json({ error: "Wpisz hasło DJ." }, { status: 400 });
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS dj_credentials (id INTEGER PRIMARY KEY CHECK(id = 1), salt TEXT NOT NULL, password_hash TEXT NOT NULL, updated_at INTEGER NOT NULL)").run();
        const credential = await env.DB.prepare("SELECT salt, password_hash FROM dj_credentials WHERE id = 1").first();
        if (!credential || await hashPassword(password, credential.salt) !== credential.password_hash) return Response.json({ error: "Nieprawidłowe hasło DJ." }, { status: 401 });
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS dj_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)").run();
        const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
        await env.DB.prepare("INSERT INTO dj_sessions (token_hash, expires_at) VALUES (?, ?)").bind(await sha256(token), Date.now() + 12 * 60 * 60 * 1000).run();
        return Response.json({ success: true }, { headers: { "Set-Cookie": `${DJ_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200`, "Cache-Control": "no-store" } });
      } catch (err) { return Response.json({ error: "Błąd logowania DJ: " + err.message }, { status: 500 }); }
    }
    if (url.pathname === "/api/dj/logout" && request.method === "POST") {
      const token = cookieValue(request, DJ_SESSION_COOKIE);
      if (token) {const result=await env.DB.prepare("DELETE FROM dj_sessions WHERE token_hash = ?").bind(await sha256(token)).run();if(result.meta?.changes)publishAuthChange();}
      return Response.json({ success: true }, { headers: { "Set-Cookie": `${DJ_SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`, "Cache-Control": "no-store" } });
    }

  return null;
}
