import { missingTable, readWithSchemaFallback } from "../storage/schema-read-fallback.mjs";
import { sha256, isAdmin } from "../auth.mjs";
import { ensureClanAchievementTables } from "../storage/achievements.mjs";
export async function handleDropPhotos(request,env,url){
    // One-time screenshot upload. Original PNG bytes are split into D1 BLOB
    // chunks below the platform's 2 MB per-value/row limit.
    if (url.pathname === "/api/clan/drops/share" && request.method === "POST") {
      let claimedAchievementId = 0;
      let claimedAt = 0;
      let insertedPhotoId = 0;
      try {
        await ensureClanAchievementTables(env);
        const body = await request.json();
        const token = String(body.token || "");
        const shareToken = String(body.shareToken || "");
        const achievementId = Number(body.achievementId);
        const imageBase64 = String(body.imageBase64 || "");
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !/^[a-f0-9]{64}$/.test(shareToken)
          || !Number.isSafeInteger(achievementId) || achievementId <= 0
          || imageBase64.length < 100 || imageBase64.length > 15000000
          || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
          return Response.json({ error: "Nieprawidlowy upload screenshotu." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        const tokenHash = await sha256(token);
        const pairing = await env.DB.prepare("SELECT token_hash FROM radio_plugin_pairings WHERE token_hash = ?").bind(tokenHash).first();
        if (!pairing) return Response.json({ error: "Plugin RuneLite nie jest sparowany." }, { status: 401, headers: { "Cache-Control": "no-store" } });
        const shareHash = await sha256(shareToken);
        const achievement = await env.DB.prepare(
          "SELECT id, category, player_name, item_name, value_gp, share_token_hash, share_owner_token_hash, share_token_used_at FROM clan_achievements WHERE id = ?"
        ).bind(achievementId).first();
        if (!achievement || achievement.share_token_hash !== shareHash
          || achievement.share_owner_token_hash !== tokenHash || achievement.share_token_used_at) {
          return Response.json({ error: "Ten drop nie moze byc juz udostepniony." }, { status: 409, headers: { "Cache-Control": "no-store" } });
        }
        let bytes;
        try { bytes = Uint8Array.from(atob(imageBase64), ch => ch.charCodeAt(0)); }
        catch { return Response.json({ error: "Nieprawidlowy obraz PNG." }, { status: 400 }); }
        if (bytes.length < 8 || bytes.length > 10000000
          || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) {
          return Response.json({ error: "Screenshot musi byc plikiem PNG do 10 MB." }, { status: 400 });
        }
        const now = Date.now();
        const photoInsert = await env.DB.prepare(
          "INSERT INTO clan_drop_photos (achievement_id, object_key, created_at) VALUES (?, ?, ?)"
        ).bind(achievementId, "d1:" + crypto.randomUUID(), now).run();
        insertedPhotoId = Number(photoInsert.meta?.last_row_id || 0);
        if (!Number.isSafeInteger(insertedPhotoId) || insertedPhotoId <= 0) throw new Error("Could not create D1 photo record.");
        claimedAt = Date.now();
        const claim = await env.DB.prepare(
          "UPDATE clan_achievements SET share_token_used_at = ? WHERE id = ? AND share_token_hash = ? AND share_owner_token_hash = ? AND share_token_used_at IS NULL"
        ).bind(claimedAt, achievementId, shareHash, tokenHash).run();
        if (!claim.meta?.changes) {
          await env.DB.prepare("DELETE FROM clan_drop_photos WHERE id = ?").bind(insertedPhotoId).run();
          insertedPhotoId = 0;
          return Response.json({ error: "Drop zostal juz udostepniony." }, { status: 409, headers: { "Cache-Control": "no-store" } });
        }
        claimedAchievementId = achievementId;
        const chunkSize = 1500000;
        const chunkStatements = [];
        for (let offset = 0, chunkIndex = 0; offset < bytes.length; offset += chunkSize, chunkIndex++) {
          const chunk = bytes.slice(offset, Math.min(offset + chunkSize, bytes.length));
          chunkStatements.push(env.DB.prepare(
            "INSERT INTO clan_drop_photo_chunks (photo_id, chunk_index, chunk_data) VALUES (?, ?, ?)"
          ).bind(insertedPhotoId, chunkIndex, chunk));
        }
        await env.DB.batch(chunkStatements);
        const oldPhotos = await env.DB.prepare(
          "SELECT id FROM clan_drop_photos ORDER BY created_at DESC, id DESC LIMIT -1 OFFSET 12"
        ).all();
        if (oldPhotos.results?.length) {
          const cleanup = [];
          for (const oldPhoto of oldPhotos.results) {
            cleanup.push(env.DB.prepare("DELETE FROM clan_drop_photo_chunks WHERE photo_id = ?").bind(oldPhoto.id));
            cleanup.push(env.DB.prepare("DELETE FROM clan_drop_photos WHERE id = ?").bind(oldPhoto.id));
          }
          await env.DB.batch(cleanup);
        }
        // Discord delivery is best effort, after durable website storage.
        // Never roll back the website photo or consume another share on failure.
        if (env.DISCORD_BOT_TOKEN) {
          try {
            const filename = "mennica-" + insertedPhotoId + ".png";
            const form = new FormData();
            const value = Number(achievement.value_gp || 0);
            const title = [achievement.player_name, achievement.item_name].filter(Boolean).join(" — ").slice(0, 256) || "Screenshot Mennicy";
            form.append("payload_json", JSON.stringify({
              allowed_mentions: { parse: [] },
              embeds: [{
                title,
                description: value > 0 ? value.toLocaleString("en-US") + " GP" : undefined,
                url: "https://miednica.site/",
                timestamp: new Date(now).toISOString(),
                image: { url: "attachment://" + filename }
              }],
              attachments: [{ id: 0, filename }],
              nonce: "mennica-" + insertedPhotoId,
              enforce_nonce: true
            }));
            form.append("files[0]", new Blob([bytes], { type: "image/png" }), filename);
            const response = await fetch("https://discord.com/api/v10/channels/1582910998380024050/messages", {
              method: "POST",
              headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN },
              body: form,
              signal: AbortSignal.timeout(8000)
            });
            if (!response.ok) console.warn("Mennica Discord screenshot delivery failed:", response.status);
          } catch (_) {
            console.warn("Mennica Discord screenshot delivery unavailable");
          }
        }
        return Response.json({ success: true, photoId: insertedPhotoId, retained: true }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        if (insertedPhotoId) {
          try {
            await env.DB.batch([
              env.DB.prepare("DELETE FROM clan_drop_photo_chunks WHERE photo_id = ?").bind(insertedPhotoId),
              env.DB.prepare("DELETE FROM clan_drop_photos WHERE id = ?").bind(insertedPhotoId)
            ]);
          } catch (_) {}
        }
        if (claimedAchievementId && claimedAt) {
          try {
            await env.DB.prepare("UPDATE clan_achievements SET share_token_used_at = NULL WHERE id = ? AND share_token_used_at = ?")
              .bind(claimedAchievementId, claimedAt).run();
          } catch (_) {}
        }
        return Response.json({ error: "Nie udalo sie udostepnic screenshotu dropu." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    if (url.pathname === "/api/clan/drops/image" && request.method === "GET") {
      try {
        const photoId = Number(url.searchParams.get("id"));
        if (!Number.isSafeInteger(photoId) || photoId <= 0) return new Response("Not found.", { status: 404 });
        const chunks = await readWithSchemaFallback(
          ()=>env.DB.prepare("SELECT c.chunk_data FROM clan_drop_photo_chunks c JOIN clan_drop_photos p ON p.id = c.photo_id WHERE p.id = ? ORDER BY c.chunk_index ASC").bind(photoId).all(),
          e=>missingTable(e,["clan_drop_photos","clan_drop_photo_chunks"]),
          ()=>ensureClanAchievementTables(env)
        );
        if (!chunks.results?.length) return new Response("Not found.", { status: 404 });
        const byteParts = chunks.results.map(row => new Uint8Array(row.chunk_data));
        const totalLength = byteParts.reduce((total, part) => total + part.length, 0);
        if (totalLength < 8 || totalLength > 10000000) return new Response("Invalid image.", { status: 500 });
        const imageBytes = new Uint8Array(totalLength);
        let cursor = 0;
        for (const part of byteParts) { imageBytes.set(part, cursor); cursor += part.length; }
        if (imageBytes[0] !== 137 || imageBytes[1] !== 80 || imageBytes[2] !== 78 || imageBytes[3] !== 71) {
          return new Response("Invalid image.", { status: 500 });
        }
        return new Response(imageBytes, {
          headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" }
        });
      } catch (err) {
        return new Response("Unable to load image.", { status: 500 });
      }
    }

    // Admin-only removal of an achievement also removes all D1 image chunks.
    if (url.pathname === "/api/admin/clan/achievements" && request.method === "DELETE") {
      try {
        if (!(await isAdmin(request, env))) return Response.json({ error: "Wymagana sesja administratora." }, { status: 401, headers: { "Cache-Control": "no-store" } });
        await ensureClanAchievementTables(env);
        const body = await request.json();
        const id = Number(body.id);
        if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Nieprawidlowe ID osiagniecia." }, { status: 400 });
        const photo = await env.DB.prepare("SELECT id FROM clan_drop_photos WHERE achievement_id = ?").bind(id).first();
        if (photo) {
          await env.DB.batch([
            env.DB.prepare("DELETE FROM clan_drop_photo_chunks WHERE photo_id = ?").bind(photo.id),
            env.DB.prepare("DELETE FROM clan_drop_photos WHERE id = ?").bind(photo.id)
          ]);
        }
        const result = await env.DB.prepare("DELETE FROM clan_achievements WHERE id = ?").bind(id).run();
        if (!result.meta?.changes) return Response.json({ error: "Osiagniecie nie istnieje." }, { status: 404 });
        return Response.json({ success: true, deleted: id }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udalo sie usunac osiagniecia." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

  return null;
}
