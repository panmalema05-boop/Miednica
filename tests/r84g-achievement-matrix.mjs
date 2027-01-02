import { instrumentD1 } from "./helpers/r84g-d1-metrics.mjs";
import { handleAchievements } from "../src/routes/achievements.mjs";
import { sha256 } from "../src/auth.mjs";

export async function measureAchievementMatrix(makeFixture, {historySizes=[0]}={}) {
  const results=[];
  for(const historySize of historySizes) for(const n of [1,5,10,25,50,100]) for(const skew of [false,true])
    for(const messageIndex of [false,true]) for(const mode of ["baseline","fast-exact","message-dedup","ideal-election"]) {
      const fixture=await makeFixture(n,{messageIndex,historySize});
      try {
        if(fixture.isolated!==true) throw new Error("Isolated fixture required");
        const measured=instrumentD1(fixture.env.DB);
        const env={...fixture.env,DB:measured.db,
          ACHIEVEMENT_INGEST_FAST_DUPLICATE_ENABLED:String(mode!=="baseline"),
          ACHIEVEMENT_INGEST_SCHEMA_READY:"true",
          ACHIEVEMENT_MESSAGE_DEDUP_ENABLED:String(mode==="message-dedup"||mode==="ideal-election"),
          ACHIEVEMENT_COMMIT_ACK_ENABLED:"false",ACHIEVEMENT_MESSAGE_ACK_ENABLED:"false"};
        const url=new URL("https://isolated.invalid/api/clan/achievements/events");
        const posts=mode==="ideal-election"?1:n;
        const rawMessage="Example Player received a drop: Twisted bow";
        const responses=await Promise.all(Array.from({length:posts},async(_,i)=>{
          const sourceTimestamp=1700000000+(skew?i:0);
          const body={token:fixture.tokens[i],eventKey:await sha256(sourceTimestamp+"|"+rawMessage),
            category:"DROP",playerName:"Example Player",localPlayerName:"Witness "+i,
            itemName:"Twisted bow",valueGp:1000000,sourceName:"",rawMessage,sourceTimestamp};
          const response=await handleAchievements(new Request(url,{method:"POST",
            headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),env,url);
          if(!response) throw new Error("Report route not matched");
          return {status:response.status,body:await response.json()};
        }));
        const metrics=measured.snapshot();
        const state=await fixture.inspect();
        results.push({n,skew,messageIndex,historySize,mode,posts,metrics,state,statuses:responses.map(r=>r.status),
          duplicates:responses.filter(r=>r.body.duplicate===true).length});
      } finally { await fixture.dispose(); }
    }
  return results;
}
