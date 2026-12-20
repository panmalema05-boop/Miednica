export async function handleGePrices(request,url,fetchUpstream=fetch){
    // 4. AKTUALNE CENY PRZEDMIOTÓW GE Z OSRS WIKI API (20997, 22486, 27277, 34717)
    if (url.pathname === "/api/ge-prices" && request.method === "GET") {
      try {
        const wikiRes = await fetchUpstream("https://prices.runescape.wiki/api/v1/osrs/latest", {
          headers: {
            "User-Agent": "KonkursChoinkowyOSRS/1.0 (contact: discord-bot)"
          },
          cf: {
            cacheTtl: 60,
            cacheEverything: true
          }
        });

        if (!wikiRes.ok) {
          return Response.json({ error: "Błąd pobierania cen z OSRS Wiki" }, { status: 502 });
        }

        const wikiData = await wikiRes.json();
        const trackedIds = ["20997", "22486", "27277", "34717"];
        const resultData = {};

        for (const id of trackedIds) {
          if (wikiData?.data?.[id]) {
            resultData[id] = wikiData.data[id];
          }
        }

        return Response.json({ data: resultData }, {
          headers: {
            "Cache-Control": "public, max-age=60"
          }
        });
      } catch (err) {
        return Response.json({ error: "Błąd połączenia z OSRS Wiki: " + err.message }, { status: 500 });
      }
    }


  return null;
}
