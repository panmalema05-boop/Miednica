import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const wranglerRequire=createRequire(require.resolve("wrangler/package.json"));
const { Miniflare }=wranglerRequire("miniflare");
import { makeAchievementFixtureFactory } from "./helpers/r84g-achievement-fixture.mjs";
import { measureAchievementMatrix } from "./r84g-achievement-matrix.mjs";

async function allocate() {
  const mf=new Miniflare({
    workers:[{
      name:"r84g-isolated",
      modules:true,
      script:"export default { fetch() { return new Response('isolated'); } }",
      compatibilityDate:"2025-01-01",
      d1Databases:{DB:"r84g-isolated"}
    }],
    d1Persist:false
  });
  try {
    return {isolated:true,DB:await mf.getD1Database("DB","r84g-isolated"),dispose:()=>mf.dispose()};
  } catch(error) { await mf.dispose(); throw error; }
}

const results=await measureAchievementMatrix(makeAchievementFixtureFactory(allocate), {historySizes:process.argv.includes('--large-history')?[0,1000,10000,100000]:[0]});
function reduction(before,after) {
  return before>0?100*(before-after)/before:null;
}
const comparison=results.map(row=>{
  const baseline=results.find(r=>r.n===row.n&&r.skew===row.skew&&r.messageIndex===row.messageIndex&&r.historySize===row.historySize&&r.mode==="baseline");
  const a=baseline.metrics,b=row.metrics;
  return {...row,reduction:{
    posts:reduction(baseline.posts,row.posts),
    statements:reduction(a.statements,b.statements),
    rowsRead:a.missingRowsRead||b.missingRowsRead?null:reduction(a.rowsRead,b.rowsRead),
    rowsWritten:a.missingRowsWritten||b.missingRowsWritten?null:reduction(a.rowsWritten,b.rowsWritten)
  },validResponses:row.statuses.every(s=>s===200)};
});
const checks=comparison.map(row=>{
  const expected=row.skew&&(row.mode==="baseline"||row.mode==="fast-exact")?row.n:1;
  const canonical=Number(row.state.canonical?.n);
  const weekly=row.state.weekly?.find(x=>x.player_key==="example player");
  const monthly=row.state.monthly?.find(x=>x.player_key==="example player");
  const rankingValid=Number(weekly?.entry_count)===expected&&Number(monthly?.entry_count)===expected;
  return {n:row.n,skew:row.skew,messageIndex:row.messageIndex,historySize:row.historySize,mode:row.mode,expected,canonical,
    valid:row.validResponses&&canonical===expected&&row.duplicates===row.posts-expected&&rankingValid,
    rankingValid};
});
console.log(JSON.stringify({environment:"ephemeral local Miniflare D1",results:comparison,checks},null,2));
if(checks.some(r=>!r.valid)) process.exitCode=1;
