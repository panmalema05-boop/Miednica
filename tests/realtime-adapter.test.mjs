import test from "node:test";
import assert from "node:assert/strict";
import {connectRealtime, notifyRealtime} from "../src/realtime/adapter.mjs";
const url = "https://example.test/api/realtime";
const request = (origin = "https://example.test") => new Request(url,{headers:{Upgrade:"websocket",Origin:origin}});
const envFor = target => ({REALTIME_HUB:{idFromName(name){assert.equal(name,"public-v1");return name;},get(){return target;}}});
test("adapter rejects foreign origin and invalid upgrades before binding access", async () => {
  const env = {get REALTIME_HUB(){throw new Error("unexpected access");}};
  assert.equal((await connectRealtime(request("https://foreign.test"),env)).status,403);
  assert.equal((await connectRealtime(new Request(url),env)).status,426);
  assert.equal((await connectRealtime(new Request(url,{method:"POST"}),env)).status,405);
  assert.equal((await connectRealtime(new Request(url,{headers:{Upgrade:"websocket"}}),env)).status,403);
});
test("same-origin upgrade forwards only required headers", async () => {
  const env = envFor({fetch(req){
    assert.equal(new URL(req.url).pathname,"/connect");
    assert.equal(req.headers.get("Upgrade"),"websocket");
    assert.equal(req.headers.get("Cookie"),null);
    return new Response("mock");
  }});
  assert.equal(await (await connectRealtime(request(),env)).text(),"mock");
});
test("missing and failing bindings return controlled failures", async () => {
  assert.equal((await connectRealtime(request(),{})).status,503);
  assert.equal((await connectRealtime(request(),envFor({fetch(){throw Error("offline");}}))).status,503);
  assert.equal(await notifyRealtime({},"radio"),false);
  assert.equal(await notifyRealtime(envFor({async publish(){throw Error("offline");}}),"radio"),false);
});
test("notification publishes allowed topics only", async () => {
  const seen=[];
  const env=envFor({async publish(topic){seen.push(topic);}});
  assert.equal(await notifyRealtime(env,"radio"),true);
  assert.equal(await notifyRealtime(env,"admin"),false);
  assert.deepEqual(seen,["radio"]);
});
