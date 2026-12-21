// Anonymous public notification feed. Never accept player/token data or dynamic SQL names.
const streams = Object.freeze({
  radio: { table: "radio_plugin_events", columns: "id, message" },
  listeners: { table: "radio_plugin_listener_events", columns: "id, message" },
  discord: { table: "radio_plugin_discord_events", columns: "id" }
});
const reply = (data, status=200) => Response.json(data, {status, headers:{"Cache-Control":"no-store", "Access-Control-Allow-Origin":"*"}});

export async function handlePluginEventsBatch(request, env, url) {
  if (url.pathname !== "/api/radio/plugin/events-batch") return null;
  if (request.method !== "GET") return reply({error:"Method not allowed"},405);
  const selected = [];
  for (const [name, raw] of url.searchParams) {
    if (!Object.hasOwn(streams,name) || selected.some(s=>s.name===name) || !/^(?:-1|0|[1-9][0-9]{0,15})$/.test(raw))
      return reply({error:"Invalid stream or cursor"},400);
    const after = Number(raw);
    if (!Number.isSafeInteger(after) || after < -1) return reply({error:"Invalid cursor"},400);
    selected.push({name,after,...streams[name]});
  }
  if (!selected.length) return reply({error:"Select at least one stream"},400);
  try {
    const statements = selected.map(({table,columns,after})=> after===-1
      ? env.DB.prepare("SELECT COALESCE(MAX(id),0) AS cursor FROM "+table)
      : env.DB.prepare("SELECT "+columns+" FROM "+table+" WHERE id > ? ORDER BY id ASC LIMIT 50").bind(after));
    // One D1 API batch, only SELECTs. Legacy routes can initialize an absent table.
    const rows = await env.DB.batch(statements);
    const result = {};
    for (let i=0;i<selected.length;i++) {
      if (!rows[i]?.success || !Array.isArray(rows[i].results)) throw new Error("Incomplete batch");
      const {name,after}=selected[i], events=after===-1?[]:rows[i].results;
      const cursor=after===-1?Number(rows[i].results[0]?.cursor||0):events.length?Number(events.at(-1).id):after;
      result[name]={events,cursor};
    }
    return reply({version:1,streams:result});
  } catch {
    // All-or-nothing response; old plugin routes remain available for recovery.
    return reply({error:"Notification batch unavailable"},503);
  }
}
