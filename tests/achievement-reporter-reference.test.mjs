import test from "node:test";
import assert from "node:assert/strict";
import { rankAchievementReporters } from "../src/realtime/achievement-reporter-registry.mjs";

test("R84f Java-compatible SHA-256 reference vector", async () => {
  const key = "1".padStart(64, "0");
  const ids = Array.from({length:5}, (_,i)=>(i+1).toString(16).padStart(32,"0"));
  const expected = [5,3,1,4,2].map(i=>ids[i-1]);
  assert.deepEqual(await rankAchievementReporters(key,ids),expected);
  assert.deepEqual(await rankAchievementReporters(key,[...ids].reverse()),expected);
});
