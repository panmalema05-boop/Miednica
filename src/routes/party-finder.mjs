import { missingTable, readWithSchemaFallback } from "../storage/schema-read-fallback.mjs";
import { notifyPluginParty } from "../realtime/adapter.mjs";
import { sha256 } from "../auth.mjs";
const reply = (data,status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function handlePartyFinder(request,env,url) {
  if (url.pathname !== "/api/party-finder") return null;
  if (request.method !== "POST") return reply({error:"Method not allowed"},405);
  try {
    const body = await request.json();
    const token = String(body.token || "");
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return reply({error:"Invalid party finder session"},401);
    const owner = await sha256(token);
    const bootstrap=()=>env.DB.prepare("CREATE TABLE IF NOT EXISTS party_finder (id TEXT PRIMARY KEY, owner TEXT NOT NULL, activity TEXT NOT NULL, capacity INTEGER NOT NULL, expires INTEGER NOT NULL, members TEXT NOT NULL)").run();
    if(body.action!=="peek")await bootstrap();
    const now = Date.now();
    const world = Number(body.world);
    const validWorld = Number.isInteger(world) && world>=301 && world<=999;
    // New read-only action never renews an owner lease or deletes rows.
    let changed=false;
    if (body.action === "list") {
      const previous=await env.DB.prepare("SELECT json_extract(members,'$[0].world') AS world FROM party_finder WHERE owner=? AND expires>?").bind(owner,now).first();
      changed=Boolean(previous && previous.world!==(validWorld?world:null));
      await env.DB.prepare("UPDATE party_finder SET expires=?, members=json_set(members,'$[0].world',?) WHERE owner=? AND expires>?").bind(now+30000,validWorld?world:null,owner,now).run();
    }
    if (body.action !== "peek") {
      const expired=await env.DB.prepare("DELETE FROM party_finder WHERE expires<=?").bind(now).run();
      changed=changed||Boolean(expired.meta.changes);
    }
    const action = String(body.action || "list");
    const id = String(body.id || "");
    const name = String(body.name || "").trim();
    if (["create","join"].includes(action) && !/^[A-Za-z0-9 _-]{1,12}$/.test(name)) return reply({error:"Invalid player name"},400);
    if (action === "create") {
      const activity = String(body.activity || "").trim();
      const capacity = Number(body.capacity);
      if (!activity || activity.length>60 || /[<>\x00-\x1f]/.test(activity) || !Number.isInteger(capacity) || capacity<2 || capacity>100) return reply({error:"Invalid party"},400);
      const result = await env.DB.prepare("INSERT INTO party_finder SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM party_finder AS existing, json_each(existing.members) AS member WHERE existing.expires>? AND (json_extract(member.value,'$.key')=? OR lower(replace(json_extract(member.value,'$.name'),'_',' '))=lower(replace(?,'_',' '))))").bind(crypto.randomUUID(),owner,activity,capacity,now+30000,JSON.stringify([{key:owner,name,world:validWorld?world:null}]),now,owner,name).run();
      if (!result.meta.changes) return reply({error:"Already in a party"},409);
    } else if (action === "join") {
      const result = await env.DB.prepare("UPDATE party_finder SET members=json_insert(members,'$[#]',json(?)) WHERE id=? AND expires>? AND json_array_length(members)<capacity AND NOT EXISTS (SELECT 1 FROM party_finder AS existing, json_each(existing.members) AS member WHERE existing.expires>? AND (json_extract(member.value,'$.key')=? OR lower(replace(json_extract(member.value,'$.name'),'_',' '))=lower(replace(?,'_',' '))))").bind(JSON.stringify({key:owner,name}),id,now,now,owner,name).run();
      if (!result.meta.changes) return reply({error:"Party full, missing or already in a party"},409);
    } else if (action === "leave") {
      const result=await env.DB.prepare("UPDATE party_finder SET members=(SELECT json_group_array(json(value)) FROM json_each(members) WHERE json_extract(value,'$.key')<>?) WHERE id=? AND owner<>? AND EXISTS (SELECT 1 FROM json_each(members) WHERE json_extract(value,'$.key')=?)").bind(owner,id,owner,owner).run();
      changed=changed||Boolean(result.meta.changes);
    } else if (action === "cancel") {
      const result=await env.DB.prepare("DELETE FROM party_finder WHERE (id=? OR ?='') AND owner=?").bind(id,id,owner).run();
      changed=changed||Boolean(result.meta.changes);
    } else if (action !== "list" && action !== "peek") return reply({error:"Unknown action"},400);
    if (changed || ["create","join"].includes(action)) await notifyPluginParty(env);
    const read=()=>env.DB.prepare("SELECT * FROM party_finder WHERE expires>? ORDER BY expires DESC LIMIT 100").bind(now).all();
    const rows = body.action==="peek"?await readWithSchemaFallback(read,e=>missingTable(e,["party_finder"]),bootstrap):await read();
    return reply({parties:rows.results.map(row=>{const members=JSON.parse(row.members);return {id:row.id,activity:row.activity,capacity:row.capacity,organizer:members[0]?.name,world:members[0]?.world??null,members:members.map(m=>m.name),owned:row.owner===owner,joined:members.some(m=>m.key===owner),expires:row.expires};})});
  } catch (error) { console.error("Party finder request failed",error); return reply({error:"Party finder unavailable"},500); }
}
