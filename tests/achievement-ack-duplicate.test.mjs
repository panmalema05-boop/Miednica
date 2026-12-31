import test from "node:test";
import assert from "node:assert/strict";
import { handleAchievements } from "../src/routes/achievements.mjs";
import { sha256 } from "../src/auth.mjs";

test("authenticated early duplicate bypasses ranking queries",async()=>{
 const token="t".repeat(48), rawMessage="Tester received a drop: Rune sword";
 const sourceTimestamp=123456;
 const eventKey=await sha256(sourceTimestamp+"|"+rawMessage);
 const queries=[];
 const env={ACHIEVEMENT_INGEST_FAST_DUPLICATE_ENABLED:"true",ACHIEVEMENT_INGEST_SCHEMA_READY:"true",DB:{
  prepare(sql){queries.push(sql);return {bind(){return this;},async first(){
   if(sql.includes("radio_plugin_pairings"))return {token_hash:await sha256(token)};
   if(sql.includes("FROM clan_achievements WHERE event_key"))return {id:7,category:"DROP",player_name:"Tester",item_name:"Rune sword",value_gp:100};
   throw Error("Unexpected query: "+sql);
  }};}
 }};
 const url=new URL("https://example.invalid/api/clan/achievements/events");
 const request=new Request(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,eventKey,category:"DROP",playerName:"Tester",localPlayerName:"Witness",itemName:"Rune sword",rawMessage,valueGp:100,sourceTimestamp})});
 const response=await handleAchievements(request,env,url);
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.duplicate,true);
 assert.equal(result.achievementId,7);
 assert.equal(result.canShare,false);
 assert.equal(queries.length,2);
});
