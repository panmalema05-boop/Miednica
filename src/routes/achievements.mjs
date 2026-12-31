import { missingTable, readWithSchemaFallback } from "../storage/schema-read-fallback.mjs";
import { notifyAchievementCommitted, notifyAchievementMessageCommitted } from "../realtime/adapter.mjs";
import { insertAchievementMessage, readRecentAchievementMessage } from "../realtime/achievement-message-dedup.mjs";
import { sha256 } from "../auth.mjs";
import { getWarsawWeekBounds, getWarsawMonthBounds } from "../warsaw-calendar.mjs";
import { ensureClanAchievementTables } from "../storage/achievements.mjs";
const readAchievementByEventKey = (env, eventKey) => env.DB.prepare(
  "SELECT id, category, player_name, item_name, value_gp, share_token_hash, share_owner_token_hash, share_token_used_at, raw_message, created_at FROM clan_achievements WHERE event_key = ?"
).bind(eventKey).first();

// Both the early-duplicate and the normal insert paths use the same owner/share contract.
async function achievementReportResponse(env, achievement, { eventKey, token, tokenHash, localPlayerName, duplicate, canonicalEventKey = eventKey }) {
  let shareToken = null;
  const isOwner = localPlayerName && localPlayerName.toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim()
    === String(achievement.player_name).toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const shareable = ["DROP", "RAID_DROP", "PET_DROP"].includes(achievement.category)
    && String(achievement.item_name || "").length > 0
    && (achievement.category === "PET_DROP" || Number(achievement.value_gp) > 0);
  if (isOwner && shareable && !achievement.share_token_used_at) {
    const candidate = await sha256("mennica-clan-drop-share:" + canonicalEventKey + ":" + token);
    const candidateHash = await sha256(candidate);
    await env.DB.prepare(
      "UPDATE clan_achievements SET share_token_hash = COALESCE(share_token_hash, ?), share_owner_token_hash = COALESCE(share_owner_token_hash, ?) WHERE id = ? AND share_token_used_at IS NULL"
    ).bind(candidateHash, tokenHash, achievement.id).run();
    const updated = await env.DB.prepare(
      "SELECT share_token_hash, share_owner_token_hash, share_token_used_at FROM clan_achievements WHERE id = ?"
    ).bind(achievement.id).first();
    if (updated && !updated.share_token_used_at
      && updated.share_owner_token_hash === tokenHash && updated.share_token_hash === candidateHash) {
      shareToken = candidate;
    }
  }
  // The row exists and owner Share processing has completed. ACK is best effort.
  await notifyAchievementCommitted(env, eventKey, tokenHash);
  if (env.ACHIEVEMENT_MESSAGE_DEDUP_ENABLED === "true" && env.ACHIEVEMENT_MESSAGE_ACK_ENABLED === "true" && typeof achievement.raw_message === "string" && Number.isSafeInteger(achievement.created_at)) {
    await notifyAchievementMessageCommitted(env, await sha256(achievement.raw_message), tokenHash, achievement.created_at);
  }
  return Response.json({
    success: true,
    achievementId: achievement.id,
    duplicate,
    canShare: !!shareToken,
    shareToken
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function handleAchievements(request,env,url){
    // Clan achievements: public event list and last ten screenshots.
    if (url.pathname === "/api/clan/achievements" && request.method === "GET") {
      try {
        const readFirst=env.ACHIEVEMENT_READ_FIRST_ENABLED==="true";
        const read=async()=>{
        const requestedPage = Number(url.searchParams.get("dropPage") || 1);
        const pageSize = 30;
        const count = await env.DB.prepare("SELECT COUNT(*) AS count FROM clan_achievements WHERE category <> 'COLLECTION_LOG'").first();
        const total = Number(count?.count || 0);
        const pages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(pages, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
        const dropEntries = await env.DB.prepare("SELECT id, category, player_name, item_name, value_gp, source_name, raw_message, created_at FROM clan_achievements WHERE category <> 'COLLECTION_LOG' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?").bind(pageSize, (page - 1) * pageSize).all();
        const requestedCollectionPage = Number(url.searchParams.get("collectionPage") || 1);
        const collectionCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM clan_achievements WHERE category = 'COLLECTION_LOG'").first();
        const collectionTotal = Number(collectionCount?.count || 0);
        const collectionPages = Math.max(1, Math.ceil(collectionTotal / pageSize));
        const collectionPage = Math.min(collectionPages, Math.max(1, Number.isSafeInteger(requestedCollectionPage) ? requestedCollectionPage : 1));
        const achievements = await env.DB.prepare(
          "SELECT id, category, player_name, item_name, value_gp, source_name, raw_message, created_at FROM clan_achievements WHERE category = 'COLLECTION_LOG' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?"
        ).bind(pageSize, (collectionPage - 1) * pageSize).all();
        const photos = await env.DB.prepare(
          "SELECT p.id AS photo_id, p.created_at AS shared_at, a.id AS achievement_id, a.category, a.player_name, a.item_name, a.value_gp, a.source_name FROM clan_drop_photos p JOIN clan_achievements a ON a.id = p.achievement_id ORDER BY p.created_at DESC, p.id DESC LIMIT 12"
        ).all();
        const week = getWarsawWeekBounds();
        const recordResetState = await env.DB.prepare("SELECT reset_at FROM clan_weekly_record_reset_state WHERE id = 1").first();
        const recordResetAt = Number(recordResetState?.reset_at || 0);
        const resetState = await env.DB.prepare(
          "SELECT top_reset_at, all_reset_at FROM clan_weekly_reset_state WHERE id = 1"
        ).first();
        const topStart = Math.max(week.start, Number(resetState?.top_reset_at || 0), Number(resetState?.all_reset_at || 0));
        const totalsStart = Math.max(week.start, Number(resetState?.all_reset_at || 0));
        const weeklyBest = await env.DB.prepare(
          "SELECT id, player_name, item_name, value_gp, created_at FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? ORDER BY value_gp DESC, created_at DESC, id DESC LIMIT 1"
        ).bind(topStart, week.end).first();
        const weeklyDropStats = await env.DB.prepare(
          "SELECT COALESCE(SUM(value_gp), 0) AS total_value_gp, COUNT(*) AS drop_count FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ?"
        ).bind(totalsStart, week.end).first();
        const weeklyDropDetails = await env.DB.prepare(
          "SELECT player_name, item_name, value_gp, created_at FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? ORDER BY value_gp DESC, created_at DESC, id DESC"
        ).bind(totalsStart, week.end).all();
        const totalValueGp = Number(weeklyDropStats?.total_value_gp || 0);
        const dropCount = Number(weeklyDropStats?.drop_count || 0);
        // Seed the permanent record from all existing history on first use.
        let weeklyAggregateRecord = await env.DB.prepare(
          "SELECT value_gp, week_start FROM clan_weekly_aggregate_record WHERE id = 1"
        ).first();
        if (!weeklyAggregateRecord) {
          const history = await env.DB.prepare(
            "SELECT created_at, value_gp FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? ORDER BY created_at ASC, id ASC"
          ).bind(recordResetAt).all();
          const totalsByWeek = new Map();
          for (const drop of (history.results || [])) {
            const bounds = getWarsawWeekBounds(Number(drop.created_at) || 0);
            const key = bounds.start;
            totalsByWeek.set(key, (totalsByWeek.get(key) || 0) + Number(drop.value_gp || 0));
          }
          let historicalBest = { valueGp: 0, weekStart: week.start };
          for (const [weekStart, valueGp] of totalsByWeek) {
            if (valueGp > historicalBest.valueGp) historicalBest = { valueGp, weekStart };
          }
          await env.DB.prepare(
            "INSERT OR IGNORE INTO clan_weekly_aggregate_record (id, value_gp, week_start, updated_at) VALUES (1, ?, ?, ?)"
          ).bind(historicalBest.valueGp, historicalBest.weekStart, Date.now()).run();
        }
        const currentCalendarWeekTotal = await env.DB.prepare(
          "SELECT COALESCE(SUM(value_gp), 0) AS total_value_gp FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ?"
        ).bind(Math.max(week.start, recordResetAt), week.end).first();
        await env.DB.prepare(
          "INSERT INTO clan_weekly_aggregate_record (id, value_gp, week_start, updated_at) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET value_gp = excluded.value_gp, week_start = excluded.week_start, updated_at = excluded.updated_at WHERE excluded.value_gp > clan_weekly_aggregate_record.value_gp"
        ).bind(Number(currentCalendarWeekTotal?.total_value_gp || 0), week.start, Date.now()).run();
        weeklyAggregateRecord = await env.DB.prepare(
          "SELECT value_gp, week_start FROM clan_weekly_aggregate_record WHERE id = 1"
        ).first();
        const recordWeek = getWarsawWeekBounds(Number(weeklyAggregateRecord?.week_start || week.start));
        const weeklyAggregateRecordDetails = await env.DB.prepare(
          "SELECT player_name, item_name, value_gp, created_at FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? ORDER BY value_gp DESC, created_at DESC, id DESC"
        ).bind(Math.max(recordWeek.start, recordResetAt), recordWeek.end).all();

        const month = getWarsawMonthBounds();
        const monthlyReset = await env.DB.prepare("SELECT reset_at FROM clan_monthly_gp_reset_state WHERE id = 1").first();
        const monthStart = Math.max(month.start, Number(monthlyReset?.reset_at || 0));
        const monthlyTop = await env.DB.prepare(
          "SELECT LOWER(REPLACE(player_name, '_', ' ')) AS player_key, MAX(player_name) AS player_name, COALESCE(SUM(value_gp), 0) AS total_value_gp, COUNT(*) AS drop_count FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? GROUP BY LOWER(REPLACE(player_name, '_', ' ')) ORDER BY total_value_gp DESC, player_key ASC LIMIT 1"
        ).bind(monthStart, month.end).first();
        const monthlyDropDetails = monthlyTop ? await env.DB.prepare(
          "SELECT player_name, item_name, value_gp, created_at FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? AND LOWER(REPLACE(player_name, '_', ' ')) = ? ORDER BY value_gp DESC, created_at DESC, id DESC"
        ).bind(monthStart, month.end, monthlyTop.player_key).all() : { results: [] };
        let weeklyBestEntryCount = 0;
        if (weeklyBest) {
          const playerKey = String(weeklyBest.player_name || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
          const entry = await env.DB.prepare("SELECT entry_count FROM clan_weekly_player_entries WHERE player_key = ?").bind(playerKey).first();
          weeklyBestEntryCount = Number(entry?.entry_count || 1);
        }
        let monthlyTopEntryCount = 0;
        if (monthlyTop) {
          const monthlyPlayerKey = String(monthlyTop.player_key || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
          const readMonthly=()=>env.DB.prepare("SELECT entry_count FROM clan_monthly_player_entries WHERE player_key = ?").bind(monthlyPlayerKey).first();
          let monthlyEntry=readFirst?await readMonthly():null;
          if(!monthlyEntry){
            await env.DB.prepare(
              "INSERT OR IGNORE INTO clan_monthly_player_entries (player_key, player_name, entry_count, updated_at) VALUES (?, ?, 1, ?)"
            ).bind(monthlyPlayerKey, monthlyTop.player_name, Date.now()).run();
            monthlyEntry=await readMonthly();
          }
          monthlyTopEntryCount = Number(monthlyEntry?.entry_count || 1);
        }
        return Response.json({
          weeklyDropStats: { totalValueGp, dropCount },
          weeklyAggregateRecord: {
            totalValueGp: Number(weeklyAggregateRecord?.value_gp || 0),
            weekStart: Number(weeklyAggregateRecord?.week_start || 0),
            details: (weeklyAggregateRecordDetails.results || []).map(drop => ({
              playerName: drop.player_name,
            itemName: drop.item_name,
              valueGp: Number(drop.value_gp || 0),
              createdAt: drop.created_at
            }))
          },
          monthlyTopDropper: monthlyTop ? {
            playerName: monthlyTop.player_name,
            totalValueGp: Number(monthlyTop.total_value_gp || 0),
            dropCount: Number(monthlyTop.drop_count || 0)
          } : null,
          monthlyTopEntryCount,
          monthlyDropDetails: (monthlyDropDetails.results || []).map(drop => ({
            playerName: drop.player_name,
            itemName: drop.item_name,
            valueGp: Number(drop.value_gp || 0),
            createdAt: drop.created_at
          })),
          weeklyDropDetails: (weeklyDropDetails.results || []).map(drop => ({
            playerName: drop.player_name,
            itemName: drop.item_name,
            valueGp: Number(drop.value_gp || 0),
            createdAt: drop.created_at
          })),
          weeklyBestEntryCount,
          weeklyBestDrop: weeklyBest ? {
            achievementId: weeklyBest.id,
            playerName: weeklyBest.player_name,
            itemName: weeklyBest.item_name,
            valueGp: Number(weeklyBest.value_gp || 0),
            createdAt: weeklyBest.created_at
          } : null,
          achievements: [...(dropEntries.results || []), ...(achievements.results || [])],
          dropPagination: { page, pages, total, pageSize },
          collectionPagination: { page: collectionPage, pages: collectionPages, total: collectionTotal, pageSize },
          drops: (photos.results || []).map(photo => ({
            id: photo.photo_id,
            achievementId: photo.achievement_id,
            category: photo.category,
            playerName: photo.player_name,
            itemName: photo.item_name,
            valueGp: Number(photo.value_gp || 0),
            sourceName: photo.source_name,
            sharedAt: photo.shared_at,
            imageUrl: "/api/clan/drops/image?id=" + encodeURIComponent(photo.photo_id)
          }))
        }, { headers: { "Cache-Control": "no-store" } });
        };
        // Schema repair only on recognised missing tables; never retry quota,
        // authorization or network errors. Plugin and admin writes are unchanged.
        if(readFirst)return await readWithSchemaFallback(read,error=>missingTable(error,[
          "clan_achievements","clan_drop_photos","clan_weekly_record_reset_state","clan_weekly_reset_state",
          "clan_weekly_aggregate_record","clan_monthly_gp_reset_state","clan_weekly_player_entries","clan_monthly_player_entries"
        ]),()=>ensureClanAchievementTables(env));
        await ensureClanAchievementTables(env);
        return await read();
      } catch (err) {
        return Response.json({ error: "Nie udalo sie pobrac osiagniec klanu." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

    // RuneLite submits only system Clan chat events. The paired token identifies
    // the client; player-name comparison controls the share button but is not
    // cryptographic proof of the game event.
    if (url.pathname === "/api/clan/achievements/events" && request.method === "POST") {
      try {
        const fastDuplicate = env.ACHIEVEMENT_INGEST_FAST_DUPLICATE_ENABLED === "true";
        // Skip lazy DDL only after the existing database schema has been explicitly verified.
        if (!fastDuplicate || env.ACHIEVEMENT_INGEST_SCHEMA_READY !== "true") {
          await ensureClanAchievementTables(env);
        }
        const body = await request.json();
        const token = String(body.token || "");
        const eventKey = String(body.eventKey || "");
        const category = String(body.category || "");
        const playerName = String(body.playerName || "").trim();
        const localPlayerName = String(body.localPlayerName || "").trim();
        const itemName = String(body.itemName || "").trim();
        const sourceName = String(body.sourceName || "").trim();
        const rawMessage = String(body.rawMessage || "").trim();
        const valueGp = Number(body.valueGp || 0);
        const sourceTimestamp = Number(body.sourceTimestamp || 0);
        if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !/^[a-f0-9]{64}$/.test(eventKey)
          || !["DROP", "RAID_DROP", "PET_DROP", "COLLECTION_LOG"].includes(category)
          || !playerName || playerName.length > 40 || !rawMessage || rawMessage.length > 1000
          || itemName.length > 160 || sourceName.length > 160
          || !Number.isSafeInteger(valueGp) || valueGp < 0 || valueGp > 9000000000000
          || !Number.isSafeInteger(sourceTimestamp) || sourceTimestamp < 0) {
          return Response.json({ error: "Nieprawidlowe dane zdarzenia Clan Chatu." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }
        const normalizedPlayer = value => String(value || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
        const normalizedMessage = normalizedPlayer(rawMessage);
        const categoryPhraseValid = category === "DROP"
          ? normalizedMessage.includes("received a drop")
          : category === "RAID_DROP"
            ? normalizedMessage.includes("received special loot from a raid:")
            : category === "COLLECTION_LOG"
              ? normalizedMessage.includes("received a new collection log item:")
              : (normalizedMessage.includes("has a funny feeling like")
                || normalizedMessage.includes("backpack:")
                || normalizedMessage.includes("something special:"));
        if (!categoryPhraseValid || !normalizedMessage.startsWith(normalizedPlayer(playerName))
          || await sha256(sourceTimestamp + "|" + rawMessage) !== eventKey) {
          return Response.json({ error: "Zdarzenie nie pasuje do oczekiwanego komunikatu systemowego." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        }

        const tokenHash = await sha256(token);
        const pairing = await env.DB.prepare("SELECT token_hash FROM radio_plugin_pairings WHERE token_hash = ?").bind(tokenHash).first();
        if (!pairing) return Response.json({ error: "Plugin RuneLite nie jest sparowany z Mennica." }, { status: 401, headers: { "Cache-Control": "no-store" } });

        // Authenticate and validate the event above before any duplicate response.
        // The UNIQUE event_key constraint remains authoritative for concurrent reports.
        if (fastDuplicate) {
          const existing = await readAchievementByEventKey(env, eventKey);
          if (existing) return await achievementReportResponse(env, existing, {
            eventKey, token, tokenHash, localPlayerName, duplicate: true
          });
        }

        const now = Date.now();
        const messageDedup = env.ACHIEVEMENT_MESSAGE_DEDUP_ENABLED === "true";
        if (messageDedup) {
          const recent = await readRecentAchievementMessage(env, rawMessage, now);
          if (recent) {
            const existing = await readAchievementByEventKey(env, recent.event_key);
            if (existing) return await achievementReportResponse(env, existing, { eventKey, canonicalEventKey: recent.event_key, token, tokenHash, localPlayerName, duplicate: true });
          }
        }
        const week = getWarsawWeekBounds(now);
        const resetState = await env.DB.prepare("SELECT top_reset_at, all_reset_at FROM clan_weekly_reset_state WHERE id = 1").first();
        const topStart = Math.max(week.start, Number(resetState?.top_reset_at || 0), Number(resetState?.all_reset_at || 0));
        const previousTop = await env.DB.prepare(
          "SELECT player_name FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? ORDER BY value_gp DESC, created_at DESC, id DESC LIMIT 1"
        ).bind(topStart, week.end).first();
        if (previousTop) {
          const previousPlayerKey = String(previousTop.player_name || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
          await env.DB.prepare(
            "INSERT OR IGNORE INTO clan_weekly_player_entries (player_key, player_name, entry_count, updated_at) VALUES (?, ?, 1, ?)"
          ).bind(previousPlayerKey, previousTop.player_name, now).run();
        }
        const monthBounds = getWarsawMonthBounds(now);
        const previousMonthlyTop = await env.DB.prepare(
          "SELECT LOWER(REPLACE(player_name, '_', ' ')) AS player_key, MAX(player_name) AS player_name FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? GROUP BY LOWER(REPLACE(player_name, '_', ' ')) ORDER BY SUM(value_gp) DESC, player_key ASC LIMIT 1"
        ).bind(monthBounds.start, monthBounds.end).first();
        if (previousMonthlyTop) {
          const previousMonthlyPlayerKey = String(previousMonthlyTop.player_key || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
          await env.DB.prepare(
            "INSERT OR IGNORE INTO clan_monthly_player_entries (player_key, player_name, entry_count, updated_at) VALUES (?, ?, 1, ?)"
          ).bind(previousMonthlyPlayerKey, previousMonthlyTop.player_name, now).run();
        }
        const insertResult = messageDedup ? await insertAchievementMessage(env, {eventKey, category, playerName, itemName, valueGp, sourceName, rawMessage, sourceTimestamp}, now) : await env.DB.prepare(
          "INSERT OR IGNORE INTO clan_achievements (event_key, category, player_name, item_name, value_gp, source_name, raw_message, source_timestamp, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(eventKey, category, playerName, itemName, valueGp, sourceName, rawMessage, sourceTimestamp, now).run();

        let canonicalEventKey = eventKey;
        let achievement = await readAchievementByEventKey(env, eventKey);
        if (!achievement && messageDedup) {
          const recent = await readRecentAchievementMessage(env, rawMessage, now);
          if (recent) { canonicalEventKey = recent.event_key; achievement = await readAchievementByEventKey(env, canonicalEventKey); }
        }
        if (!achievement) throw new Error("Event insert failed.");

        if (Number(insertResult.meta?.changes || 0) > 0
          && ["DROP", "RAID_DROP"].includes(achievement.category) && Number(achievement.value_gp) > 0) {
          const currentTop = await env.DB.prepare(
            "SELECT id, player_name, value_gp FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? ORDER BY value_gp DESC, created_at DESC, id DESC LIMIT 1"
          ).bind(topStart, week.end).first();
          if (currentTop && Number(currentTop.id) === Number(achievement.id)) {
            const playerKey = String(achievement.player_name || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
            await env.DB.prepare(
              "INSERT INTO clan_weekly_player_entries (player_key, player_name, entry_count, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(player_key) DO UPDATE SET player_name = excluded.player_name, entry_count = clan_weekly_player_entries.entry_count + 1, updated_at = excluded.updated_at"
            ).bind(playerKey, achievement.player_name, now).run();
          }

          const monthTopAfterInsert = await env.DB.prepare(
            "SELECT LOWER(REPLACE(player_name, '_', ' ')) AS player_key, MAX(player_name) AS player_name FROM clan_achievements WHERE category IN ('DROP', 'RAID_DROP') AND value_gp > 0 AND created_at >= ? AND created_at < ? GROUP BY LOWER(REPLACE(player_name, '_', ' ')) ORDER BY SUM(value_gp) DESC, player_key ASC LIMIT 1"
          ).bind(monthBounds.start, monthBounds.end).first();
          const insertedPlayerKey = String(achievement.player_name || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
          const monthlyLeaderKey = String(monthTopAfterInsert?.player_key || "").toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ").trim();
          if (monthlyLeaderKey && monthlyLeaderKey === insertedPlayerKey) {
            await env.DB.prepare(
              "INSERT INTO clan_monthly_player_entries (player_key, player_name, entry_count, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(player_key) DO UPDATE SET player_name = excluded.player_name, entry_count = clan_monthly_player_entries.entry_count + 1, updated_at = excluded.updated_at"
            ).bind(insertedPlayerKey, achievement.player_name, now).run();
          }
        }

        return await achievementReportResponse(env, achievement, { eventKey, canonicalEventKey, token, tokenHash, localPlayerName,
          duplicate: !(Number(insertResult.meta?.changes || 0) > 0) });
      } catch (err) {
        return Response.json({ error: "Nie udalo sie zapisac zdarzenia klanu." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

  return null;
}
