import { isAdmin } from "../auth.mjs";
export async function handleNews(request,env,url){
    // 6. NEWSY: publiczne pobieranie wpisów i trwały zapis w D1
    if (url.pathname === "/api/news" && request.method === "GET") {
      try {
        const { results } = await env.DB.prepare(
          "SELECT id, title, caption, image_url AS imageUrl, date_label AS dateLabel, created_at AS createdAt FROM news_posts ORDER BY created_at DESC"
        ).all();
        return Response.json(results);
      } catch (err) {
        return Response.json({ error: "Nie udało się pobrać newsów: " + err.message }, { status: 500 });
      }
    }

    if (url.pathname === "/api/admin/news") {
      if (!(await isAdmin(request, env))) return Response.json({ error: "Sesja wygasla. Zaloguj sie ponownie." }, { status: 401 });

      if (request.method === "GET") {
        return Response.json({ success: true, message: "Autoryzacja poprawna!" });
      }

      if (request.method === "POST") {
        try {
          const body = await request.json();
          const title = String(body.title || "").trim().slice(0, 100);
          const caption = String(body.caption || "").trim().slice(0, 600);
          const imageUrl = String(body.imageUrl || "").trim();
          const dateLabel = String(body.dateLabel || "").trim().slice(0, 40);
          const createdAt = Number(body.createdAt) || Date.now();

          if (!imageUrl || !caption) {
            return Response.json({ error: "Zdjęcie i podpis są wymagane." }, { status: 400 });
          }
          if (imageUrl.length > 1_500_000) {
            return Response.json({ error: "Zdjęcie jest za duże. Wybierz mniejszy plik." }, { status: 413 });
          }
          if (!(imageUrl.startsWith("data:image/") || /^https:\/\//i.test(imageUrl))) {
            return Response.json({ error: "Nieprawidłowy format zdjęcia." }, { status: 400 });
          }

          const result = await env.DB.prepare(
            "INSERT INTO news_posts (title, caption, image_url, date_label, created_at) VALUES (?, ?, ?, ?, ?)"
          ).bind(title, caption, imageUrl, dateLabel, createdAt).run();

          return Response.json({ success: true, id: String(result.meta.last_row_id) });
        } catch (err) {
          return Response.json({ error: "Błąd zapisu newsa: " + err.message }, { status: 500 });
        }
      }

      if (request.method === "DELETE") {
        try {
          const body = await request.json();
          const id = Number(body.id);
          if (!Number.isInteger(id) || id <= 0) {
            return Response.json({ error: "Nieprawidłowe ID wpisu." }, { status: 400 });
          }
          await env.DB.prepare("DELETE FROM news_posts WHERE id = ?").bind(id).run();
          return Response.json({ success: true });
        } catch (err) {
          return Response.json({ error: "Błąd usuwania newsa: " + err.message }, { status: 500 });
        }
      }

      return Response.json({ error: "Metoda niedozwolona." }, { status: 405 });
    }

  return null;
}
