# R84 registry security review (static, not executed)

Registry requires realtime and plugin WebSocket flags, configured clan and valid epoch. Registration validates token syntax, hashes token, reads pairing excluding revoked tokens, verifies client ID, rejects duplicate owner/client and caps roster at 500. Nonce and latest attachment protect against stale async registration. Pairing mutation invalidation clears pending registrations. Roster contains opaque IDs, not tokens or client IDs.

ACK delivery requires registered submitting owner and enabled flags. Message ACK additionally requires negotiated recipient capability and canonical row age 0–4999 ms. remainingMs is a JSON number, compatible with the stricter plugin parser. Exact ACK uses separate event key. No new polling or per-event reporter election database query.

Limitations: clan string is client supplied; pairing authentication does not independently establish in-game clan membership. A valid paired client is not proof of an authentic game event. Existing ingestion trust model remains; do not describe registry as stronger membership authentication. Registration cooldown is per socket, not a global rate limit. Verify existing connection limiter and pairing invalidation call sites before release. Validate internal ACK endpoint isolation and durable commit ordering in integration tests.

No production flags changed, no tests run. Rollback: revert this documentation commit independently.
