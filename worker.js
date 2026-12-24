import {meterD1,newD1Metrics} from "./src/diagnostics/d1-meter.mjs";
import {classifyDiagnostic} from "./src/diagnostics/classify.mjs";
import { diagnosticControl, recordDiagnostic } from "./src/diagnostics/adapter.mjs";
import { handleClanRoster } from "./src/routes/clan-roster.mjs";
import { handleBoss } from "./src/routes/boss-week.mjs";
import { ensureRadioBanTables as ensureRadioModerationStorage } from "./src/storage/radio-moderation.mjs";
import { handleSessions } from "./src/routes/sessions.mjs";
import { handleHeaderAnnouncements } from "./src/routes/header-announcements.mjs";
import { handleContest } from "./src/routes/contest.mjs";
import { handleAdminTrees } from "./src/routes/admin-trees.mjs";
import { handleNews } from "./src/routes/news.mjs";
import { handleGePrices } from "./src/routes/ge-prices.mjs";
import { handleRadioModeration } from "./src/routes/radio-moderation.mjs";
import { handleRadioQueue } from "./src/routes/radio-queue.mjs";
import { handlePluginEventsBatch } from "./src/routes/plugin-events-batch.mjs";
import { handleRadioEvents } from "./src/routes/radio-events.mjs";
import { handleRadioListeners } from "./src/routes/radio-listeners.mjs";
import { handleRadioAdminStatus } from "./src/routes/radio-admin-status.mjs";
import { handleClueWallet } from "./src/routes/clue-wallet.mjs";
import { handleQueueSkip } from "./src/routes/radio-queue-skip.mjs";
import { handleRadioSkip } from "./src/routes/radio-skip.mjs";
import { handlePartyFinder } from "./src/routes/party-finder.mjs";
import { handlePluginSnapshot } from "./src/routes/plugin-snapshot.mjs";
import { handleRadioPairing } from "./src/routes/radio-pairing.mjs";
import { handleRadioTelemetry } from "./src/routes/radio-telemetry.mjs";
import { handleDropPhotos } from "./src/routes/drop-photos.mjs";
import { handleAchievements } from "./src/routes/achievements.mjs";
import { handleWeeklyReset } from "./src/routes/weekly-reset.mjs";
import { handleDiscordWebhook } from "./src/routes/discord-webhook.mjs";
import { handleDiscordCalendar } from "./src/routes/discord-calendar.mjs";
import { handleClanCoffer } from "./src/routes/clan-coffer.mjs";
import { handlePublicSnapshot } from "./src/routes/public-snapshot.mjs";
import { handleDiscordFeed } from "./src/routes/discord-feed.mjs";
import { handleChat } from "./src/routes/chat.mjs";
import { connectRealtime, connectPluginEvents } from "./src/realtime/adapter.mjs";
import { handleWom } from "./src/routes/wom.mjs";
import { isDJ } from "./src/auth.mjs";
// CLOUDFLARE WORKER — backend API i serwowanie assetów.
// Granice domen: routing, autoryzacja admin/DJ, chat, radio, WOM i pozostałe API.
// Walidacja uprawnień musi pozostać po stronie serwera; UI nie jest zabezpieczeniem.
// Zmiana endpointu/payloadu wymaga sprawdzenia wszystkich klientów frontendu.

// --- Bezpieczne logowanie administratora: haslo w D1, sesja w ciasteczku HttpOnly ---
async function route(request, env, ctx) {
    const url = new URL(request.url);
    const diagnosticResponse=await diagnosticControl(request,env,url);
    if(diagnosticResponse)return diagnosticResponse;
    if(url.pathname==="/api/realtime/plugin-events")return connectPluginEvents(request,env);
    // Disabled by default. Explicit activation requires connection policy review.
    if (url.pathname === "/api/realtime" && env.REALTIME_ENABLED === "true") {
      return connectRealtime(request, env);
    }
    const publicSnapshotResponse = await handlePublicSnapshot(request,env,url);
    if (publicSnapshotResponse) return publicSnapshotResponse;
    const rosterResponse = await handleClanRoster(request,env,url);
    if (rosterResponse) return rosterResponse;
    const bossResponse = await handleBoss(request,env,url);
    if (bossResponse) return bossResponse;

    const ensureRadioBanTables = () => ensureRadioModerationStorage(env);

    // The moderation page is a static asset, so Wrangler routes this one path
    // through the Worker first. Unauthenticated visitors are redirected away.
    if (url.pathname === "/radio-banned.html") {
      if (!(await isDJ(request, env))) return Response.redirect(new URL("/", url.origin), 302);
      return env.ASSETS.fetch(request);
    }

    const womResponse = await handleWom(request,url);
    if (womResponse) return womResponse;

    const sessionsResponse = await handleSessions(request,env,url,ctx);
    if (sessionsResponse) return sessionsResponse;

    const contestResponse = await handleContest(request,env,url);
    if (contestResponse) return contestResponse;

    const headerAnnouncementsResponse = await handleHeaderAnnouncements(request,env,url);
    if (headerAnnouncementsResponse) return headerAnnouncementsResponse;

    const chatResponse = await handleChat(request,env,url,ctx);
    if (chatResponse) return chatResponse;

    const weeklyResetResponse = await handleWeeklyReset(request,env,url);
    if (weeklyResetResponse) return weeklyResetResponse;

    const achievementsResponse = await handleAchievements(request,env,url);
    if (achievementsResponse) return achievementsResponse;

    const dropPhotosResponse = await handleDropPhotos(request,env,url);
    if (dropPhotosResponse) return dropPhotosResponse;

    const radioAdminStatusResponse = await handleRadioAdminStatus(request,env,url);
    if (radioAdminStatusResponse) return radioAdminStatusResponse;

    const radioListenersResponse = await handleRadioListeners(request,env,url,ctx);
    if (radioListenersResponse) return radioListenersResponse;

    const pluginEventsBatchResponse = await handlePluginEventsBatch(request,env,url);
    if (pluginEventsBatchResponse) return pluginEventsBatchResponse;
    const radioEventsResponse = await handleRadioEvents(request,env,url,ctx);
    if (radioEventsResponse) return radioEventsResponse;

    const discordWebhookResponse = await handleDiscordWebhook(request,env,url);
    if (discordWebhookResponse) return discordWebhookResponse;

    const cofferResponse = await handleClanCoffer(request,env,url);
    if (cofferResponse) return cofferResponse;
    const calendarResponse = await handleDiscordCalendar(request,env,url);
    if (calendarResponse) return calendarResponse;
    const discordFeedResponse = await handleDiscordFeed(request,env,url);
    if (discordFeedResponse) return discordFeedResponse;

    const pluginSnapshotResponse = await handlePluginSnapshot(request,env,url,ensureRadioBanTables,ctx);
    if (pluginSnapshotResponse) return pluginSnapshotResponse;
    const radioTelemetryResponse = await handleRadioTelemetry(request,env,url,ctx);
    if (radioTelemetryResponse) return radioTelemetryResponse;

    const partyFinderResponse = await handlePartyFinder(request,env,url);
    if (partyFinderResponse) return partyFinderResponse;
    const radioPairingResponse = await handleRadioPairing(request,env,url);
    if (radioPairingResponse) return radioPairingResponse;

    const radioSkipResponse = await handleRadioSkip(request,env,url,ensureRadioBanTables,ctx);
    if (radioSkipResponse) return radioSkipResponse;

    const queueSkipResponse = await handleQueueSkip(request,env,url,ctx);
    if (queueSkipResponse) return queueSkipResponse;

    const clueWalletResponse = await handleClueWallet(request,env,url,ensureRadioBanTables,ctx);
    if (clueWalletResponse) return clueWalletResponse;

    const radioQueueResponse = await handleRadioQueue(request,env,url,ensureRadioBanTables,undefined,ctx);
    if (radioQueueResponse) return radioQueueResponse;

    const radioModerationResponse = await handleRadioModeration(request,env,url,ensureRadioBanTables,ctx);
    if (radioModerationResponse) return radioModerationResponse;

    const gePricesResponse = await handleGePrices(request,url);
    if (gePricesResponse) return gePricesResponse;

    const newsResponse = await handleNews(request,env,url);
    if (newsResponse) return newsResponse;

    const adminTreesResponse = await handleAdminTrees(request,env,url);
    if (adminTreesResponse) return adminTreesResponse;

    // Stary ogólny panel administratora został usunięty.
    if (url.pathname === "/admin" || url.pathname === "/admin.html") {
      return new Response("Not Found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    // 9. Pliki statyczne
    return env.ASSETS.fetch(request);
}
export default {
 async fetch(request,env,ctx){
  if(env.DIAGNOSTICS_ENABLED!=="true")return route(request,env,ctx);
  if(!classifyDiagnostic(request))return route(request,env,ctx);
  const metrics=env.DIAGNOSTICS_D1_METER==="true"?newD1Metrics():undefined;
  // Preserve binding identity and existing caches unless experimental SQL metering is explicitly enabled.
  const measured=metrics&&env.DB?Object.create(env,{DB:{value:meterD1(env.DB,metrics)}}):env;
  try{const response=await route(request,measured,ctx);recordDiagnostic(request,env,ctx,response.status,metrics);return response;}
  catch(error){recordDiagnostic(request,env,ctx,500,metrics);throw error;}
 }
};
