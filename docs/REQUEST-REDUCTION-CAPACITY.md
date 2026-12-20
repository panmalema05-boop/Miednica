# Capacity and rollout gate — local evidence, 2026-12-19

Scope: optimization/request-reduction only. No production deployment, changes to RuneLite, or production data access. This is a capacity estimate, not a billing report or deployment approval.

## Measured HTTP and recovery

Native audit commit [a5f1fab](https://github.com/zlotych30/Miednica/commit/a5f1fab2f07b957a55b0a56e5349a41fb6e82ff0), [five independent native CI jobs](https://github.com/zlotych30/Miednica/actions/runs/50498568387). Each profile runs 65 seconds with actual local Workerd, migrated local D1 and WebSocket. The baseline uses the fallback schedule, not the complete historical site. Startup excluded. Heartbeat remains enabled.

| Active listeners | Before HTTP | Healthy HTTP | Reduction | Healthy HTTP/hour* | 100k HTTP reached after* |
|---:|---:|---:|---:|---:|---:|
| [1](https://github.com/zlotych30/Miednica/actions/runs/50498568387/job/155816559300) | 31 | 9 | 70.97% | 498 | 200.62 h |
| [10](https://github.com/zlotych30/Miednica/actions/runs/50498568387/job/155816559314) | 320 | 90 | 71.88% | 4,985 | 20.06 h |
| [25](https://github.com/zlotych30/Miednica/actions/runs/50498568387/job/155816559330) | 781 | 225 | 71.19% | 12,462 | 8.02 h |
| [50](https://github.com/zlotych30/Miednica/actions/runs/50498568387/job/155816559346) | 1,585 | 477 | 69.91% | 26,418 | 3.79 h |
| [100](https://github.com/zlotych30/Miednica/actions/runs/50498568387/job/155816559084) | 3,053 | 1,000 | 67.25% | 55,385 | 1.81 h |

*Linear extrapolation of one short healthy sample, assuming uninterrupted activity and no other traffic. 200.62 h is cumulative usage, not a prediction across daily quota resets. WebSocket upgrades, other endpoints, plugin traffic, actual browser playback, CPU, cloud cache, and traffic bursts are excluded. Not a forecast of the actual bill.

At 100 users the controlled socket interruption lasted 11.359 s and generated 538 HTTP requests, without HTTP errors. The test recorded 500 attempts, of which 200 opened sockets, with remaining attempts directed to a synthetic loopback 503 endpoint. No actual Cloudflare traffic. All clients recovered; measured group fanout duration was 794 ms (not a per-client percentile). Healthy HTTP p95 at 100 users was 724.5 ms vs 695.7 ms baseline; savings do not imply lower latency.

## Distinct Cloudflare quotas

Official references, reviewed 2026-12-19:
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/): Free 100,000 Worker requests/day; reset at midnight UTC. Initial incoming WebSocket upgrade is a request; subsequent messages are not additional Worker HTTP requests. Static assets have separate treatment. Measure CPU as well.
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/): Free 5 million rows read/day, 100,000 rows written/day, 5 GB storage. Index updates can increase charged rows written. SQL statements and rows are different metrics.
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/): Free SQLite-backed DOs have separate 100,000 request/day and duration quotas. Measure DO requests, active GB-seconds, SQLite usage and hibernation; do not infer them from Worker HTTP counts.

At 100 active listeners the steady heartbeat interval alone implies 24,000 enabled heartbeats/hour (100 * 3600 / 15). Indexed updates may charge more than one row per heartbeat. The isolated native heartbeat route audit records SQL metadata for 1/10/25/50/100 listeners with runtime schema initialization on/off/on. It uses a steady listener set, includes the existing last_seen index and verifies response and persisted timestamp. It excludes joins/leaves, expiry and event creation; local D1 metadata is not the billing dashboard.

## Native heartbeat route result

[Verified CI job](https://github.com/zlotych30/Miednica/actions/runs/50499438507/job/155819268782), code commit [d03fde0](https://github.com/zlotych30/Miednica/commit/d03fde096584799f2fcbf02753dd6d1cd59ae38a), log markers D1_LOCAL_HEARTBEAT_TOTALS and D1_LOCAL_HEARTBEAT_ROUTE_AUDIT. All 15 profiles passed, including rollback. Actual route response, count and persisted heartbeat were checked.

| Listener set | SQL statements (legacy -> ready) | Rows read (legacy -> ready) | Rows written (legacy -> ready) | Projected steady reads/hour* | Projected steady writes/hour* |
|---:|---:|---:|---:|---:|---:|
| 1 | 12 -> 6 | 8 -> 6 | 2 -> 2 | 1,440 | 480 |
| 10 | 12 -> 6 | 17 -> 15 | 2 -> 2 | 36,000 | 4,800 |
| 25 | 12 -> 6 | 32 -> 30 | 2 -> 2 | 180,000 | 12,000 |
| 50 | 12 -> 6 | 57 -> 55 | 2 -> 2 | 660,000 | 24,000 |
| 100 | 12 -> 6 | 107 -> 105 | 2 -> 2 | 2,520,000 | 48,000 |

*Steady-state heartbeat only: 240 calls/hour per active listener. Excludes HTTP initialization, queue/chat reads, joins/leaves, tier events, expiry, retry bursts and all RuneLite traffic. At 100 active listeners the steady projected heartbeat alone reaches 5m reads in ~1.98 hours and 100k writes in ~2.08 hours. This is a linear extrapolation of local metadata and constant concurrency, not a billing report.

In the 100-listener ready profile, native meta reports 100 rows read by the COUNT query, 1 row read each by upsert, stale cleanup, the two singleton reads, and conditional update. Heartbeat upsert writes two rows (including index); other statements write zero on a stable set. The exact COUNT is O(N) per heartbeat and aggregated read usage is approximately O(N²) as listeners increase. Removing runtime schema setup saves six statements per request but only two reads and no writes. Do not equate 50% fewer SQL statements with 50% less D1 row usage.

Next design candidate: maintain an exact active-count representation with atomic expiry and presence changes, preserving 45-second expiry, website count, RuneLite event thresholds and last-listener queue clearing. Do not implement or enable a cached, approximate counter or change heartbeat interval without a separate behavior review; prove concurrency, restart and expiry equivalence before adoption. Keep the existing indexed upsert until a safe write-saving alternative is validated.

## Gate before any production change

- [x] Local native load and reconnect for all five sizes.
- [x] Local backend regression at tested load SHA and heartbeat audit SHA: [151/151 tests](https://github.com/zlotych30/Miednica/actions/runs/50499438537/job/155819268771).
- [x] Native full Worker legacy and migrated contract profiles: [CI](https://github.com/zlotych30/Miednica/actions/runs/50497989464).
- [x] Local heartbeat D1 audit and exact rows read/written, including readiness rollback: [CI job](https://github.com/zlotych30/Miednica/actions/runs/50499438507/job/155819268782).
- [ ] Compare native D1 row usage to actual cloud metrics in isolated staging.
- [ ] Record browser CI completion at current code, and actual unmodified RuneLite client + YouTube playback on staging.
- [ ] Confirm deployed SHA, schema, backup/restore, real plan and available quota in owner dashboard; use separate staging Worker/D1/DO and no real webhook secrets.
- [ ] Measure daily and peak Worker requests, DO requests/duration, D1 row usage and actual plugin traffic. Suggested capacity budget: keep projected daily usage under 80% of each applicable free quota including fallback and all other routes; this is a proposed threshold, not Cloudflare policy.
- [ ] If any budget fails, agree on further optimization or a suitable plan before rollout. Do not silently lengthen heartbeat TTL/interval, remove announcements or change plugin behavior.
- [ ] Owner explicitly approves staged rollout and rollback procedure in REQUEST-REDUCTION-ROLLOUT.md.

No production readiness claim is made. Local tests cannot establish the remaining external prerequisites.

## Exact listener counter — verified local D1 result (2026-12-19)

The unfiltered COUNT batch at [97416ca](https://github.com/zlotych30/Miednica/commit/97416ca779d7f819203c96a8364d1e7a1dfb3f46) preserved behavior but did not reduce native D1 row usage ([CI](https://github.com/zlotych30/Miednica/actions/runs/50513890827/job/155863983421)). Replaced by the opt-in trigger-maintained singleton at [6a9f3ba](https://github.com/zlotych30/Miednica/commit/6a9f3ba2ecca09609806307a643bfac640f75485), with no production config or automatic migration changes.

[Native D1 job](https://github.com/zlotych30/Miednica/actions/runs/50514180459/job/155864893433): all 25 steady profiles passed, marker D1_LOCAL_HEARTBEAT_TOTALS. Exact count is 6 reads/request independent of tested size; both baseline and optimized are 6 SQL statements and 2 rows written per steady heartbeat. Comparison is schema-ready baseline vs schema-ready plus exact count, same synthetic fixture, not whole-site traffic.

| Listeners | Reads/heartbeat before -> after | Reduction | Reads/hour before -> after | Writes/hour before -> after |
|---:|---:|---:|---:|---:|
| 1 | 6 -> 6 | 0% | 1,440 -> 1,440 | 480 -> 480 |
| 10 | 15 -> 6 | 60% | 36,000 -> 14,400 | 4,800 -> 4,800 |
| 25 | 30 -> 6 | 80% | 180,000 -> 36,000 | 12,000 -> 12,000 |
| 50 | 55 -> 6 | 89.09% | 660,000 -> 72,000 | 24,000 -> 24,000 |
| 100 | 105 -> 6 | 94.29% | 2,520,000 -> 144,000 | 48,000 -> 48,000 |

Hourly projections assume 240 heartbeats per active listener. Exclude joins/departures/expiry and other routes. Triggers add counter writes during actual insert/delete (not steady UPSERT UPDATE); no measured write reduction and no claim that free quota is sufficient. At 100 steady listeners the previous estimated 100k writes in ~2.08 h remains unchanged; Workers HTTP request count also unchanged by this server-only stage.

Native transitions marker D1_LOCAL_EXACT_COUNT_TRANSITIONS confirms initialization/reapply, expiry, duplicate, last-listener queue/state clear and end event, concurrent exact counts, other-route direct deletion, RuneLite cap and rollback. [Backend 151/151](https://github.com/zlotych30/Miednica/actions/runs/50514180382/job/155864893052); [full native Worker legacy/migrated matrices and websocket](https://github.com/zlotych30/Miednica/actions/runs/50514180388) passed with default flags. The real RuneLite binary and actual playback/cloud measurements remain unverified. Browser audit for this code: [run](https://github.com/zlotych30/Miednica/actions/runs/50514180474), in progress at recording time.

Activation gate: see docs/MODULES.md for optional schema and writer restrictions (no INSERT OR REPLACE on listener table), atomic bootstrap and flag rollback. No production change authorized or performed.

## Heartbeat write reduction — native isolated experiments (2026-12-19)

[d9fc09a](https://github.com/zlotych30/Miednica/commit/d9fc09ada44c47eadc4642e785e3ab23bb7a5131): 30 native profiles, [CI](https://github.com/zlotych30/Miednica/actions/runs/50517307392/job/155874609460). [22bd28f](https://github.com/zlotych30/Miednica/commit/22bd28fac755796b0a678f85cd225104ec039124): 40 native profiles, [CI](https://github.com/zlotych30/Miednica/actions/runs/50517584580/job/155875483646), marker D1_LOCAL_HEARTBEAT_WRITE_TOTALS. Both passed. Fixtures use eight simulated 15s rounds per listener, synchronized and evenly staggered, fresh synthetic tables, exact TTL and per-mutation count checks, including strict expiry, duplicate, reordered/backdated, direct cleanup, leave and reconnect. This is isolated storage SQL, not full Worker route performance or live load. Writes/hour are extrapolated steady heartbeat only; no join/leave overhead.

| Listeners | Indexed baseline writes/h | 30s bucket | 60s bucket | Guarded scan estimate (sync–staggered) |
|---:|---:|---:|---:|---:|
| 1 | 480 | 360 | 300 | 300–300 |
| 10 | 4,800 | 3,600 | 3,000 | 2,460–2,490 |
| 25 | 12,000 | 9,000 | 7,500 | 6,060–6,090 |
| 50 | 24,000 | 18,000 | 15,000 | 12,060–12,090 |
| 100 | 48,000 | 36,000 | 30,000 | 24,060–24,090 |

At 100 listeners, per 800 measured heartbeats: baseline 2,400 reads / 1,600 writes; 30s bucket 3,200 / 1,200; 60s bucket 32,900 / 1,000; guarded scan 4,400–4,600 / 802–803. The 30s bucket saves 25% writes with 33.3% more storage-subset reads; 60s bucket saves 37.5% writes with excessive reads. Guarded scan saves ~49.8% writes at 100, with extra guard/occasional scan reads. No production schema or application code changes, and no existing index removed. Do not equate these results to whole-route reads: prior optimized route also performs status queries outside this benchmark.

Recommended next design: opt-in conservative expiry guard, no expiry index in isolated schema only, maintain safe lower bound on insert/backdated writes; preserve exact timestamps and direct cleanup semantics. Before integration, review all queue/skip/pairing consumers; compare actual Worker route and native D1 row usage, worst-case missed heartbeats/expiry bursts/restarts, simultaneous clients and exact cutoff. Restore timestamp index on rollback; maintain fallback path. The current two-write steady baseline remains active on the branch; no application route integration or deployment here.

Even a single persistent write per heartbeat at 100 listeners implies 24,000 writes/hour before all other traffic. Thus this cannot by itself guarantee free-tier capacity. Further changes would require separately evaluated architecture/traffic choices, not silently changing 15s/45s semantics.

[Backend regression for experiment commit](https://github.com/zlotych30/Miednica/actions/runs/50517584493/job/155875483657) passed; [browser audit](https://github.com/zlotych30/Miednica/actions/runs/50517584581) pending at record time. Prior exact-counter browser audit [passed](https://github.com/zlotych30/Miednica/actions/runs/50514180474).

## Guarded exact expiry integration — verified actual handler (2026-12-19)

Code [b33c47d](https://github.com/zlotych30/Miednica/commit/b33c47d9222de245d0617fcf38434d4a8dceb2c5). Shared optional cleanup used by heartbeat, queue, browser/plugin skip, queue-skip and pairing. Separate guard singleton, exact timestamps and existing event/authorization semantics. Both readiness flags required; no production migration/config change. Explicit activation/rollback scripts in scripts/radio-expiry-guard-schema.mjs, procedure in docs/MODULES.md.

[Native D1 route audit](https://github.com/zlotych30/Miednica/actions/runs/50518998476/job/155879879832), marker D1_LOCAL_GUARDED_HEARTBEAT_SUMMARY: at **each** size 1/10/25/50/100, indexed baseline -> guarded -> index restored: SQL statements 6 -> 7 -> 6; rows read 6 -> 8 -> 6; rows written 2 -> 1 -> 2. All 15 profiles and strict cutoff, backdated write, missing singleton, idempotent bootstrap, rollback index restoration, concurrent count/leave and queue cleanup checks passed. This measures a single steady heartbeat prior to guard refresh, not an hourly workload. At 100 active listeners × 240 heartbeats/h, the steady-only projection is 48,000 -> 24,000 writes/h and 144,000 -> 192,000 reads/h; actual expiry scans, joins/leaves and other endpoints add costs. Earlier eight-round experimental estimates are not actual integrated-route measurements.

[Backend regression 151/151](https://github.com/zlotych30/Miednica/actions/runs/50518998485/job/155879879831). [Actual Worker matrix](https://github.com/zlotych30/Miednica/actions/runs/50518998490) passed legacy, migrated and [guarded](https://github.com/zlotych30/Miednica/actions/runs/50518998490/job/155879879994) plus WebSocket smoke. Guarded marker REALTIME_FULL_WORKER_AUDIT includes pairing/revocation, concurrent duplicate votes, unanimous skip, queue votes, reorder, moderation, telemetry, wallet, reconnect, listener cleanup, plugin events and chat. [Browser audit](https://github.com/zlotych30/Miednica/actions/runs/50518998555) still running at record time. No real RuneLite binary, YouTube playback or actual Cloudflare staging billing measured. Free quota limitation remains; no production activation approved.

## Combined native HTTP + D1 load audit (2026-12-19)

Test-only commit [4ab4c80](https://github.com/zlotych30/Miednica/commit/4ab4c806ad9157d982396be5be98264f3661960f); [all five profiles passed](https://github.com/zlotych30/Miednica/actions/runs/50520360351), [backend 151/151](https://github.com/zlotych30/Miednica/actions/runs/50520360354/job/155884135060). Two matched ~65s phases, actual local Worker and disposable D1, fallback polling + indexed exact baseline versus connected WebSocket + exact guarded expiry. HTTP counts exclude WebSocket upgrades, mutation/setup/control and outage phases; no real YouTube player, admin polling, telemetry, other site modules or RuneLite binary. D1 native metadata recorded via test-only wrapper; `first` uses `all` to obtain metadata, potentially overcounting non-unique queries. Not production billing. Results:

| Users | HTTP before/after | D1 rows read before/after | D1 rows written before/after | HTTP p95 ms before/after | Reconnect ms | Job |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 32/9 | 426/116 | 8/5 | 24.2/22.7 | 3415 | [pass](https://github.com/zlotych30/Miednica/actions/runs/50520360351/job/155884135357) |
| 10 | 312/90 | 6384/1511 | 80/41 | 87.5/89.5 | 4473 | [pass](https://github.com/zlotych30/Miednica/actions/runs/50520360351/job/155884135393) |
| 25 | 776/225 | 25242/5276 | 200/101 | 254.4/239 | 4363 | [pass](https://github.com/zlotych30/Miednica/actions/runs/50520360351/job/155884135381) |
| 50 | 1572/500 | 83124/16052 | 400/252 | 293.1/400 | 3776 | [pass](https://github.com/zlotych30/Miednica/actions/runs/50520360351/job/155884134953) |
| 100 | 3048/1000 | 282216/52102 | 800/502 | 807.4/666.8 | 2947 | [pass](https://github.com/zlotych30/Miednica/actions/runs/50520360351/job/155884135269) |

All five steady phases reported zero HTTP errors; outage fallback, reconnect and mutation fanout assertions passed. At 100 users: HTTP −67.2%, D1 reads −81.5%, writes −37.3%. Steady local phase hourly extrapolation (not production measurement):

| Users | HTTP/h before/after | D1 read/h before/after | D1 write/h before/after | Hours to first free limit after (core only) | Hours with telemetry estimate |
|---:|---:|---:|---:|---:|---:|
| 1 | 1772/498 | 23593/6424 | 443/277 | >24 | >24 |
| 10 | 17280/4984 | 353581/83681 | 4431/2271 | 20.06 | 5.89 |
| 25 | 42978/12461 | 1397997/292200 | 11077/5594 | 8.03 | 2.36 |
| 50 | 87065/27692 | 4603791/889034 | 22154/13957 | 3.61 | 1.14 |
| 100 | 168810/55385 | 15630184/2885649 | 44307/27803 | 1.73 | 0.57 |

Free daily limits: Workers 100,000 requests, D1 5,000,000 rows read and 100,000 rows written; DO has separate limits. Sources: https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/d1/platform/pricing/ ; https://developers.cloudflare.com/durable-objects/platform/pricing/ . No actual billing account access. Telemetry scenario adds estimated 1,200 HTTP requests and writes and 2,400 reads per hour per independent actively playing browser at stable 3s cadence; native telemetry route audit previously measured 2 reads/1 write per POST. Actual track/timing/error behavior can vary. At 100 independent browsers this could add 120,000 HTTP and writes/h. Core + telemetry estimate 175,385 HTTP/h, 3,125,649 reads/h, 147,803 writes/h, first free limit ~34 min (HTTP), excluding other traffic. Next recommended separate change: cross-user telemetry reporter with failover and unchanged legacy RuneLite contract; suppress redundant disabled heartbeat safely and decouple public snapshot from expensive private data. No production, main or plugin changes. Browser [current audit](https://github.com/zlotych30/Miednica/actions/runs/50520360367) pending as of documentation; [previous browser audit](https://github.com/zlotych30/Miednica/actions/runs/50514180474/job/155864893427) showed mocked desktop/mobile 39 -> 11 requests/65s.
