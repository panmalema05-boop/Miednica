# Phase 3: realtime and public radio state
Candidate based on main a01e0136dc980f646625be06b65c42c32964c17a and previously rehearsed realtime code 25ce2fe86a387d870db864a83776bcd0eae804a8.
The production worker configuration and default HTML are deliberately unchanged. No production migration/deployment is performed by these workflows.

## Local verification
- Regression workflow: backend, HTTP-only production bundle, desktop/mobile browser tests.
- Realtime local integration: Workerd + disposable D1, legacy/migrated/guarded.
- Realtime native load audit: 1/10/25/50/100 synthetic clients, HTTP fallback, reconnect, exact count, SQL and fanout metrics. This is not a measurement of production, RuneLite or YouTube traffic.
- Phase 2 read-first paths remain: 10 statements per warm HTTP snapshot with a wallet, identity and track. Readiness flags no longer change warm wallet or paired nick GET cost.

## Deployment gate (separate release)
Verify production Worker config, D1 schema, existing DO classes/migration tags and rate-limit namespace before any change. Never deploy disposable local config or dummy DB IDs.
First stage: export RealtimeHub from worker.realtime.mjs, provision a SQLite DO binding REALTIME_HUB with a unique migration tag and REALTIME_CONNECT_LIMITER with a verified namespace. Enable REALTIME_ENABLED and the radio-chat frontend profile only after bindings are verified. Preserve phase 1/2 frontend flags. No private data is broadcast; clients re-fetch authoritative HTTP data on invalidation. Retain HTTP polling with reconnect/backoff. Keep optional readiness flags off initially.
Second stage: verify relevant migrated D1 tables before RADIO_PUBLIC_COALESCE_ENABLED + RADIO_SKIP_SCHEMA_READY. Public data is only coalesced in-flight; per-client votes, wallet and identity remain private HTTP data. Presence WS needs verified exact-count and heartbeat schema; enable separately after counter parity/expiry and legacy RuneLite compatibility tests. Do not apply optional exact-count triggers or reporter schema automatically.
Rollback: disable the frontend realtime profile and REALTIME_ENABLED, plus any optional realtime/schema flags, restore previous HTTP Worker/assets version if necessary. Keep additive DO/schema resources intact (no destructive rollback). Monitor exact counts, queue/skip behaviour, 429/5xx and D1 usage; abort on mismatch. The same HTTP routes remain available to RuneLite; its source is untouched.
