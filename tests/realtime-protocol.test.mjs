import test from "node:test";
import assert from "node:assert/strict";
import { createInvalidation, parseInvalidation } from "../src/realtime/protocol.mjs";

test("public topics round trip with only the allowed fields", () => {
  for (const topic of ["radio", "chat", "header-announcements", "boss-week", "discord-events"]) {
    assert.deepEqual(parseInvalidation(createInvalidation(topic)), {
      version: 1, type: "invalidate", topic
    });
  }
});
test("unsupported topics cannot be emitted", () => {
  for (const topic of ["admin", "session", "__proto__", null, {}, 1]) {
    assert.throws(() => createInvalidation(topic), TypeError);
  }
});
test("invalid or private payloads are rejected", () => {
  for (const raw of [null, {}, "", "{", "null", "[]", "x".repeat(257),
    JSON.stringify({version: 2, type: "invalidate", topic: "radio"}),
    JSON.stringify({version: 1, type: "write", topic: "radio"}),
    JSON.stringify({version: 1, type: "invalidate", topic: "admin"}),
    JSON.stringify({version: 1, type: "invalidate", topic: "radio", session: "test-secret"}),
    JSON.stringify({version: 1, type: "invalidate", topic: "radio", payload: {nick: "test"}})
  ]) assert.equal(parseInvalidation(raw), null);
});
