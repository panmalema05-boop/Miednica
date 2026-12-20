import { isAdmin } from "../auth.mjs";
import { ensureClanAchievementTables } from "../storage/achievements.mjs";
export async function handleWeeklyReset(request,env,url){
    // Admin-only statistics reset and full achievement cleanup.
    if (url.pathname === "/api/admin/clan/weekly-reset" && request.method === "POST") {
      try {
        if (!(await isAdmin(request, env))) return Response.json({ error: "Wymagana sesja administratora." }, { status: 401, headers: { "Cache-Control": "no-store" } });
        await ensureClanAchievementTables(env);
        const body = await request.json();
        const mode = String(body.mode || "");
        if (!["topweekly", "allweekly", "weeklyrecord", "liczniki", "all"].includes(mode)) return Response.json({ error: "Nieprawidlowa komenda resetu." }, { status: 400 });
        if (mode === "all" && body.confirm !== true) return Response.json({ error: "Wymagane potwierdzenie usuniecia wszystkich osiagniec." }, { status: 400, headers: { "Cache-Control": "no-store" } });
        const now = Date.now();
        if (mode === "liczniki" || mode === "all") {
          // D1 batch is transactional; delete image chunks before their metadata. Do not reset AUTOINCREMENT IDs.
          const cleanup = mode === "all" ? [
            env.DB.prepare("DELETE FROM clan_drop_photo_chunks"),
            env.DB.prepare("DELETE FROM clan_drop_photos"),
            env.DB.prepare("DELETE FROM clan_achievements"),
            env.DB.prepare("DELETE FROM clan_weekly_player_entries"),
            env.DB.prepare("DELETE FROM clan_monthly_player_entries")
          ] : [];
          await env.DB.batch([
            ...cleanup,
            env.DB.prepare("UPDATE clan_weekly_reset_state SET top_reset_at = ?, all_reset_at = ? WHERE id = 1").bind(now, now),
            env.DB.prepare("UPDATE clan_weekly_aggregate_record SET value_gp = 0, week_start = 0, updated_at = ? WHERE id = 1").bind(now),
            env.DB.prepare("UPDATE clan_weekly_record_reset_state SET reset_at = ? WHERE id = 1").bind(now),
            env.DB.prepare("UPDATE clan_monthly_gp_reset_state SET reset_at = ? WHERE id = 1").bind(now)
          ]);
        } else if (mode === "weeklyrecord") {
          await env.DB.prepare("UPDATE clan_weekly_aggregate_record SET value_gp = 0, week_start = 0, updated_at = ? WHERE id = 1").bind(now).run();
          await env.DB.prepare("UPDATE clan_weekly_record_reset_state SET reset_at = ? WHERE id = 1").bind(now).run();
        } else if (mode === "topweekly") {
          await env.DB.prepare("UPDATE clan_weekly_reset_state SET top_reset_at = ? WHERE id = 1").bind(now).run();
        } else {
          await env.DB.prepare("UPDATE clan_weekly_reset_state SET top_reset_at = ?, all_reset_at = ? WHERE id = 1").bind(now, now).run();
        }
        return Response.json({ success: true, mode, resetAt: now }, { headers: { "Cache-Control": "no-store" } });
      } catch (err) {
        return Response.json({ error: "Nie udalo sie wykonac resetu." }, { status: 500, headers: { "Cache-Control": "no-store" } });
      }
    }

  return null;
}
