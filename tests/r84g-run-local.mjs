import { Miniflare } from "miniflare";
import { makeAchievementFixtureFactory } from "./helpers/r84g-achievement-fixture.mjs";
import { measureAchievementMatrix } from "./r84g-achievement-matrix.mjs";

async function allocate() {
  const mf=new Miniflare({
    modules:true,
    script:"export default { fetch() { return new Response('isolated'); } }",
    compatibilityDate:"2025-01-01",
    d1Databases:{DB:"r84g-isolated"},
    d1Persist:false
  });
  try {
    return {isolated:true,DB:await mf.getD1Database("DB"),dispose:()=>mf.dispose()};
  } catch(error) { await mf.dispose(); throw error; }
}

const results=await measureAchievementMatrix(makeAchievementFixtureFactory(allocate));
function reduction(before,after) {
  return before>0?100*(before-after)/before:null;
}
const comparison=results.map(row=>{
  const baseline=results.find(r=>r.n===row.n&&r.skew===row.skew&&r.mode==="baseline");
  const a=baseline.metrics,b=row.metrics;
  return {...row,reduction:{
    posts:reduction(baseline.posts,row.posts),
    statements:reduction(a.statements,b.statements),
    rowsRead:a.missingRowsRead||b.missingRowsRead?null:reduction(a.rowsRead,b.rowsRead),
    rowsWritten:a.missingRowsWritten||b.missingRowsWritten?null:reduction(a.rowsWritten,b.rowsWritten)
  },validResponses:row.statuses.every(s=>s===200)};
});
console.log(JSON.stringify({environment:"ephemeral local Miniflare D1",results:comparison},null,2));
if(comparison.some(r=>!r.validResponses)) process.exitCode=1;
