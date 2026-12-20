import { missingTable, readWithSchemaFallback } from "../storage/schema-read-fallback.mjs";
import { isAdmin } from "../auth.mjs";
export async function handleHeaderAnnouncements(request,env,url){
    // Persistent OSRS header announcements; writes require an administrator session.
    if (url.pathname === "/api/header-announcements") {
      try {
        const initialize=()=>env.DB.prepare("CREATE TABLE IF NOT EXISTS header_announcements (id INTEGER PRIMARY KEY CHECK(id = 1), left_text TEXT NOT NULL DEFAULT '', dragon_text TEXT NOT NULL DEFAULT '', rune_text TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)").run();
        const publicRead=request.method==="GET"&&env.PUBLIC_CLAN_READ_FIRST_ENABLED==="true";
        if(!publicRead)await initialize();
        if (request.method === "GET") {
          const read=()=>env.DB.prepare("SELECT left_text, dragon_text, rune_text, updated_at FROM header_announcements WHERE id = 1").first();
          const row=publicRead?await readWithSchemaFallback(read,e=>missingTable(e,["header_announcements"]),initialize):await read();
          return Response.json({ announcements: { left: row?.left_text || "", dragon: row?.dragon_text || "", rune: row?.rune_text || "" }, updated_at: row?.updated_at || null }, { headers: { "Cache-Control": "no-store" } });
        }
        if (request.method === "POST") {
          if (!(await isAdmin(request, env))) return Response.json({ error: "Tylko administrator moze zmieniac ogloszenia postaci." }, { status: 401 });
          const body = await request.json();
          const slot = String(body.slot || "");
          if (!["left", "dragon", "rune"].includes(slot)) return Response.json({ error: "Nieprawidlowa postac." }, { status: 400 });
          const rawText = String(body.text || "").trim();
          const asciiText = rawText.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[łŁ]/g, c => c === "Ł" ? "L" : "l");
          if (!asciiText || asciiText.length > 300) return Response.json({ error: "Wiadomosc musi miec od 1 do 300 znakow." }, { status: 400 });
          const column = slot === "left" ? "left_text" : slot === "dragon" ? "dragon_text" : "rune_text";
          await env.DB.prepare("INSERT INTO header_announcements (id, left_text, dragon_text, rune_text, updated_at) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET " + column + " = excluded." + column + ", updated_at = excluded.updated_at").bind(slot === "left" ? asciiText : "", slot === "dragon" ? asciiText : "", slot === "rune" ? asciiText : "", Date.now()).run();
          return Response.json({ success: true, slot, text: asciiText }, { headers: { "Cache-Control": "no-store" } });
        }
        return Response.json({ error: "Metoda niedozwolona." }, { status: 405 });
      } catch (err) {
        return Response.json({ error: "Nie udalo sie pobrac lub zapisac ogloszenia." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }
  return null;
}
