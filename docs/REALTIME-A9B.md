# A9b — radio SQL fast paths and optional indexes

Baseline and exact source rollback: A8b 2fbc74c963cbb3d4912108dfd24f0df4716995f1.
Candidate only. No production deployment, DB changes, RuneLite or frontend changes.
The A9b config is explicitly disposable/local: synthetic D1 ID, local
namespace, no real Discord IDs or required secrets, preview URLs disabled.
No production-ready A9b configuration is supplied. Preparing any live
configuration requires separate review and explicit owner approval.
All API URL/method/body/status/cache/cookie semantics remain unchanged.
A8b frontend profile and timing are unchanged.

## Guarded changes
- `RADIO_EMPTY_STEADY_READY`: heartbeat for an already-disabled client
  with count zero and both plugin/party status values already zero can skip
  the legacy status reads and no-op UPDATE only if all mutation metadata
  proves zero changes. Atomic existing D1 batch, no caches; actual removal,
  expiry, inconsistent or absent status, and failed renewal retain legacy
  reconciliation, including end-party events and queue clearing. The
  existing active steady-state path remains unchanged.
- The same flag makes public GET omit the subsequent legacy no-op status
  read/UPDATE only if exact count and party status are already zero and the
  sampled public state has no current track and queue is empty. Requires
  existing exact/steady/heartbeat schema flags. Missing/drifting statuses,
  nonempty snapshots and final departure retain existing handling. The
  existing public snapshot is still sampled before the exact-count batch,
  as in A8b.
- `RADIO_PRIVATE_VOTES_COMBINED`: only the existing coalesced public radio
  snapshot path with both queue and track and a valid client ID combines
  the two private vote lookups into one bound UNION ALL query. No private
  vote, cookie, identity or wallet enters the shared Durable Object.
  Both vote values are now sampled at the earlier queue-vote read point;
  concurrent writes still trigger the existing invalidations. Invalid
  IDs, empty queue, missing public RPC and old route paths retain the old
  queries; recognized missing track-vote table retains legacy recovery.
  All existing authorization checks and cookie precedence remain intact.
- Two optional indexes in `scripts/radio-a9b-index-schema.mjs`: latest
  pairing lookup ordered by client/created_at/token_hash; queue ordering
  by status/COALESCE(queue_position,id)/id. Existing indexes retained.
  Tested locally, NOT in automatic migrations or build scripts.
  Before separate production approval inspect existing index definitions
  and schema (especially queue_position); validate CREATE INDEX cost,
  storage and incremental write cost on a copy of real-sized data.
  Do not assume real production currently lacks equivalent indexes.
  If names already exist with a different definition, stop. Apply
  atomically on an isolated DB first; drop during rollback only indexes
  actually added by this stage.

## Measurements
Actual SQLite execution with A8b vs A9b flags, trigger-maintained exact
count, stable seeded state, paired browser client ID, one queue entry and
one track for active reads. One independent sequential GET each unless
explicitly concurrent. Not Cloudflare billed rows or a production load test.

| Path | A8b SQL | A9b SQL |
|---|---:|---:|
| Confirmed idle presence POST | 6 | 3 |
| Stable idle radio GET | 7 | 5 |
| Stable active GET (queue+track) | 7 | 6 |
| Active WS renewal | 3 | 3 |

All stable GET/idle POST fixtures have zero changed rows. Active renewal
continues to change one presence row. In a simultaneous burst of 100
active GETs, A8b coalesced public reads use 502 statements, A9b 402.
The 60s idle presence and radio checkpoint cadence are unchanged, so the
modeled hourly idle SQL is 780 -> 480 per browser (-38.46%, 300 saved).
For 1/10/25/50/100 independent browsers: 780/7800/19500/39000/78000 ->
480/4800/12000/24000/48000. No additional HTTP reduction; A8b's HTTP
improvements and telemetry cadence remain unchanged. Other website
requests and RuneLite requests are not included. Index EXPLAIN shows
search via the two new indexes, with no temp B-tree for ordering, same
selected nick and same queue result. Indexes add storage and write
overhead; D1 actual billed read/write rows need separate live-sized
isolated measurement.

## Validation / rollback
Run `node --test tests/*.test.mjs` and static checks, build A8b frontend,
dry-run A9b isolated candidate (never deploy). Test fixtures cover 1/10/25/50/100, simultaneous
reads, last leave, exact 45s expiry, missing status, drift, old transport,
cookie priority, invalid ID, wallet, public snapshot separation, index
idempotence, tie order and rollback. Existing tests cover radio/plugin
contract, track advancement, votes, moderation, telemetry, sessions and
auth. Browser CI reuses A8b smoke tests; no production traffic.
Rollback: explicitly set both new flags to "false" (keep_vars can retain
bindings), use original A8b candidate build/config/source if needed. If
optional indexes were applied, use exported rollback in an atomic batch
after verifying they were introduced solely by A9b. No stored records,
credentials, DO migrations or plugin files changed.
