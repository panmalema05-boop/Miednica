import { ensureClanAchievementTables } from "../../src/storage/achievements.mjs";
import { sha256 } from "../../src/auth.mjs";

// allocate must return a fresh local D1 binding and a disposal callback.
// Never pass a deployed Worker binding.
export function makeAchievementFixtureFactory(allocate) {
  return async function makeFixture(n, {messageIndex=false,historySize=0}={}) {
    if(!Number.isInteger(n)||n<1||n>100) throw new Error("Invalid client count");
    const local=await allocate();
    if(local.isolated!==true) throw new Error("Local database required");
    const DB=local.DB;
    try {
      await ensureClanAchievementTables({DB});
      if(messageIndex) await DB.prepare('CREATE INDEX idx_r84g_message_created ON clan_achievements(raw_message, created_at DESC)').run();
      // Capture actual fixture indexes; do not silently add an unverified production index.
      const indexes=(await DB.prepare("PRAGMA index_list(clan_achievements)").all()).results;
      if(!indexes.some(index=>Number(index.unique)===1)) throw new Error("Missing unique achievement index");
      const existing=await DB.prepare("SELECT COUNT(*) AS n FROM clan_achievements").first();
      const paired=await DB.prepare("SELECT COUNT(*) AS n FROM radio_plugin_pairings").first();
      if(Number(existing.n)!==0||Number(paired.n)!==0) throw new Error("Fresh fixture required");
      const tokens=[];
      const now=Date.now();
      for(let i=0;i<n;i++) {
        const token="R84gSyntheticToken_"+String(i).padStart(24,"0");
        tokens.push(token);
        await DB.prepare("INSERT INTO radio_plugin_pairings(token_hash,client_id,created_at) VALUES(?,?,?)")
          .bind(await sha256(token),"fixture-"+i,now).run();
      }
      await DB.prepare("INSERT INTO clan_achievements(event_key,category,player_name,item_name,value_gp,raw_message,created_at) VALUES(?,?,?,?,?,?,?)")
        .bind(await sha256("fixture-seed"),"DROP","Seed Player","Seed item",100,"Seed Player received a drop: Seed item",now).run();
      if(![0,1000,10000,100000].includes(historySize)) throw new Error("Invalid history size");
      for(let offset=0;offset<historySize;offset+=500) {
        const count=Math.min(500,historySize-offset);
        await DB.prepare("WITH RECURSIVE seq(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM seq WHERE i+1 < ?) INSERT INTO clan_achievements(event_key,category,player_name,item_name,value_gp,raw_message,created_at) SELECT 'history-' || (i+?), 'DROP', 'Historical Player', 'Historical item', 100, 'Historical drop ' || (i+?), ? FROM seq").bind(count,offset,offset,now-40*86400000).run();
      }
      const lookupPlan=(await DB.prepare("EXPLAIN QUERY PLAN SELECT event_key FROM clan_achievements WHERE raw_message = ? AND created_at > ? ORDER BY created_at DESC, id DESC LIMIT 1").bind("Example Player received a drop: Twisted bow",now-5000).all()).results;
      const dedupPlan=(await DB.prepare("EXPLAIN QUERY PLAN SELECT 1 FROM clan_achievements WHERE raw_message = ? AND created_at > ?").bind("Example Player received a drop: Twisted bow",now-5000).all()).results;
      return {isolated:true,env:{DB},tokens,dispose:()=>local.dispose(),
        inspect:async()=>({
          indexes,lookupPlan,dedupPlan,
          canonical:await DB.prepare("SELECT COUNT(*) AS n FROM clan_achievements WHERE player_name = ?").bind("Example Player").first(),
          weekly:(await DB.prepare("SELECT player_key,entry_count FROM clan_weekly_player_entries ORDER BY player_key").all()).results,
          monthly:(await DB.prepare("SELECT player_key,entry_count FROM clan_monthly_player_entries ORDER BY player_key").all()).results
        })};
    } catch(error) { await local.dispose(); throw error; }
  };
}
