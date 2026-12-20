/* Wise Old Man public proxy routes. Return null for unmatched requests. */
export async function handleWom(request,url,fetchUpstream=fetch){
    // Publiczny podgląd pięciu ostatnich zmian nicku grupy Wise Old Man.
    if (url.pathname === "/api/wom/name-changes" && request.method === "GET") {
      try {
        const upstream = await fetchUpstream("https://api.wiseoldman.net/v2/groups/14406/name-changes?limit=5", {
          headers: { "Accept": "application/json" }
        });
        if (!upstream.ok) return Response.json({ error: "Wise Old Man chwilowo nie odpowiada." }, {
          status: 502, headers: { "Cache-Control": "no-store" }
        });
        const changes = await upstream.json();
        if (!Array.isArray(changes)) throw new Error("Nieprawidłowa odpowiedź Wise Old Man.");
        return Response.json(changes.slice(0, 5), { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
      } catch (err) {
        return Response.json({ error: "Nie udało się pobrać zmian nicku Wise Old Man." }, {
          status: 502, headers: { "Cache-Control": "no-store" }
        });
      }
    }

    // Publiczny podgląd pięciu ostatnich zdarzeń grupy Wise Old Man.
    if (url.pathname === "/api/wom/activity" && request.method === "GET") {
      try {
        const upstream = await fetchUpstream("https://api.wiseoldman.net/v2/groups/14406/activity?limit=5", {
          headers: { "Accept": "application/json" }
        });
        if (!upstream.ok) {
          return Response.json({ error: "Wise Old Man chwilowo nie odpowiada." }, {
            status: 502,
            headers: { "Cache-Control": "no-store" }
          });
        }
        const activity = await upstream.json();
        if (!Array.isArray(activity)) throw new Error("Nieprawidłowa odpowiedź Wise Old Man.");
        return Response.json(activity.slice(0, 5), {
          headers: { "Cache-Control": "public, max-age=60, s-maxage=60" }
        });
      } catch (err) {
        return Response.json({ error: "Nie udało się pobrać aktywności Wise Old Man." }, {
          status: 502,
          headers: { "Cache-Control": "no-store" }
        });
      }
    }


  return null;
}
