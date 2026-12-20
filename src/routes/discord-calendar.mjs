// Read-only scheduled events; credentials never leave the Worker.
let cached = null;
let pending = null;
export async function handleDiscordCalendar(request, env, url) {
  if (url.pathname !== "/api/discord/calendar" || request.method !== "GET") return null;
  const guild = String(env.DISCORD_GUILD_ID || "");
  const token = env.DISCORD_BOT_TOKEN;
  const headers = {"Cache-Control":"public, max-age=60"};
  if (!/^\d{17,20}$/.test(guild) || !token) return Response.json({error:"Calendar unavailable"}, {status:503});
  try {
    if (!cached || cached.guild !== guild || cached.until <= Date.now()) {
      if (!pending) pending = (async () => {
        const response = await fetch("https://discord.com/api/v10/guilds/" + guild + "/scheduled-events?with_user_count=true", {headers:{Authorization:"Bot " + token}});
        if (!response.ok) throw new Error("Discord unavailable");
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error("Invalid response");
        const events = rows.filter(e => (e.status === 1 || e.status === 2) && !e.channel_id && /^\d{17,20}$/.test(e.id) && Number.isFinite(Date.parse(e.scheduled_start_time))).map(e => ({
          id:e.id, name:e.name, description:e.description || "", start:e.scheduled_start_time, end:e.scheduled_end_time || null,
          location:e.entity_metadata?.location || "", interested:e.user_count ?? null, url:"https://discord.com/events/" + guild + "/" + e.id
        }));
        cached = {guild, until:Date.now()+60000, events};
      })().finally(() => { pending = null; });
      await pending;
    }
    return Response.json({events:cached.events}, {headers});
  } catch {
    return Response.json({error:"Calendar unavailable"}, {status:503,headers:{"Cache-Control":"no-store"}});
  }
}
