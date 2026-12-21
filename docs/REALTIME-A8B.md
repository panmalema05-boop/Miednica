# A8b — request reduction candidate
Base/rollback: A7b d1813287b0cb2bff7898c54187e7b1e2a7439196.
No production deployment, D1 migration, RuneLite build or API changes.

## Scope and safeguards
- Explicit candidate build profile `radio-a8b` adds A8 request reduction,
  the existing shared heartbeat and public Discord reader to A7b.
- Radio: 60s healthy reconciliation, 3s disconnected/failed-read retry,
  immediate invalidation and visibility return, 10s request deadline.
  Chat: 300s healthy reconciliation, 10s disconnected/failed-read retry,
  immediate invalidation/visibility return and 10s request deadline.
  Concurrent direct refreshes request a follow-up instead of dropping a hint.
  All role/session and paired chat identities remain private HTTP data;
  no role, cookie, wallet, paired identity or vote is broadcast.
  A7b auth status policy, credentials and independent server checks retained.
- Correction to A7b: forward internal `publishAuthStatus` through the actual
  DurableObject wrapper (the core already implemented the method).
  No new public client message type or authorization path.
- Presence: 15s loop still updates local tab state; active sessions still
  renew via WS with HTTP fallback and server 45s expiry. Only confirmed
  disabled/empty radio with healthy socket and recent valid observation may
  defer periodic HTTP, bounded by the 60s safety reconciliation. Explicit
  enable/disable, unload, failed/unknown states and nonzero count are not
  deferred. Retaining this last HTTP check avoids dropping legacy listener
  status/end-of-party cleanup after abrupt disconnect. Same-browser successful
  heartbeats may be shared using existing Web Locks helper (no role sharing);
  storage/API failure falls back to original request behavior.
- Public-only overlap coalescing for Discord calendar/board, boss-week and
  header announcements, allowlisted GET, credentials omitted, strict shape
  checks before accepting peer data, 10s freshness and 2s peer-wait bound.
  Manual Discord refresh bypasses sharing. No persistent snapshots. Separate
  browsers or non-overlapping reads may still need each request. Radio/chat
  snapshots remain private; do not broadcast them. Calendar/board/boss/header
  refresh cadence is unchanged.
- Achievement GET: read first on known schemas, bootstrap only on recognized
  missing tables; no lazy schema DDL for every successful GET. Existing
  monthly counter row read before attempting insert; absent row initialized
  using original idempotent write. Record update kept atomic/conditional
  (do not skip it based on a possibly stale prior read); plugin ingestion and
  admin mutation paths unchanged. No migration. Public API shape unchanged.

## Measurements
Virtual scheduler using shipped code; idle radio, one visible tab per
independent browser, healthy WS, no mutations or reconnects, and four
other periodic site reads totaling 46/h. External fetches and startup
excluded. These are modeled HTTP counts, not a live Cloudflare bill.
Safety decision: 178/h rather than the aspirational 118/h (60 extra
reconciliation calls); reduction 69.6%. Public overlap sharing may save more
for multiple tabs; not double-counted below.

| Users/tabs | A7b HTTP/h | A8b HTTP/h | SQLite achievement SQL before | After |
|---:|---:|---:|---:|---:|
|1|586|178|36|20|
|10|5860|1780|360|200|
|25|14650|4450|900|500|
|50|29300|8900|1800|1000|
|100|58600|17800|3600|2000|

SQLite measurements execute actual statements on seeded, in-memory fixture;
36 -> 20 includes 12 DDL instructions removed, 44.4% fewer statements,
zero changed rows on warm reads, equivalent response and rollback. This
is not D1 billed rows. Separate local tests measure simultaneous two public
endpoint reads: 2N -> 2 HTTP in one browser with compatible APIs; separate
browser fallback 2N. No extra savings assumed for non-overlapping reads.

Limitations: best-effort WS hints can be silently missed until the bounded
checkpoint or focus. Private chat nick UI can be stale during that interval;
all mutations still recheck the session server-side. No production load test. Local verification: 231/231 Node tests, static checks and candidate frontend build passed. Browser and Cloudflare dry-run are CI gates; no local browser executable available.

## Rollback
Use A7b candidate config with `ACHIEVEMENT_READ_FIRST_ENABLED` explicitly set to "false" (keep_vars can retain old bindings)
and original `radio-presence-reporter-auth-events` frontend. To restore
exact A7b source, use original branch/commit (or non-force revert A8b commits).
No new schema/DO migrations or plugin files to reverse. Keep the A7b auth
wrapper correction when performing a flag rollback; reverting the code
exactly would also revert that correction.
