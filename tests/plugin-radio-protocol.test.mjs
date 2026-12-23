import test from "node:test";
import assert from "node:assert/strict";
import {parsePluginRadioMessage as parse} from "../src/realtime/plugin-radio-protocol.mjs";
const token="a".repeat(40);
test("native radio requests accept only exact supported shapes",()=>{
 for(const m of [{version:1,type:"private-session-auth",token},{version:1,type:"plugin-track-read"},{version:1,type:"plugin-skip-read",videoId:"abcdefghijk",startedAt:1}])assert.deepEqual(parse(JSON.stringify(m)),m);
});
test("native radio rejects malformed, oversized and extra fields",()=>{
 for(const m of [null,[],{version:2,type:"plugin-track-read"},{version:1,type:"plugin-track-read",token},{version:1,type:"private-session-auth",token:"short"},{version:1,type:"plugin-skip-read",videoId:"abcdefghijk",startedAt:-1},{version:1,type:"plugin-skip-read",videoId:"abcdefghijk",startedAt:1.5}])assert.equal(parse(JSON.stringify(m)),null);
 assert.equal(parse("x".repeat(257)),null);
 assert.equal(parse("{"),null);
});
