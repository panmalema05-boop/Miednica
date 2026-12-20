# A3b: shared reporter with an existing hibernatable realtime hub

Base: A3a 0e2cba454a95a75e218350bc98791f7b5522c71d, not released.
Production is A2b; A3b remains opt-in, no automatic production migration.
Preserve 5-second stable sample cadence, 9-second D1 lease, immediate detected
owner pause/seek changes, legacy HTTP clients and RuneLite GET payload.
One successful conditional claim/renewal uses one SQL statement; denied claims
check the current track to preserve 409. Legacy no-header samples retain
success and clear any old reporter lease instead of extending it accidentally.
Mixed legacy tabs still send and may write independently; no guaranteed
single reporter until clients use the new release.

Reporter IDs are ephemeral tab identifiers (not auth or identity); only D1
stores the current reporter ID, never expose it via GET or WebSocket.
Lease notifications use only public track ID, start time, expiry and protocol
version. D1 is authoritative. WS hints are best-effort, no new timers,
alarms, persistent DO state or storage. Existing hub sends lease hints to all
radio subscribers (including unscoped sockets), so evaluate actual fanout/cost.
No change to the listener counter, queues, votes, or RuneLite source code.

## Isolated local measurement
Actual browser scheduler, SQLite queries and hub broadcast; 60 virtual seconds
of initial playback plus 60 steady seconds. One simulated plugin GET per sec
(60 GETs each minute; not a measured actual plugin polling interval).

| users | A3a POSTs/min | A3b first minute POSTs | A3b steady POSTs | A3a SQL/min | A3b first SQL/min | A3b steady SQL/min | steady writes | WS frames/min |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|1|12|12|12|72|72|72|12|12|
|10|120|21|12|180|90|72|12|120|
|25|300|36|12|360|120|72|12|300|
|50|600|61|12|660|170|72|12|600|
|100|1200|111|12|1260|270|72|12|1200|

Each healthy window has 12 push RPCs; WS frames are outbound fanout, not HTTP.
First minute includes election burst (one request from each tab).
Stable 100-listener POST reduction 99% vs A3a; 99.8% vs original 1s per tab.
No savings for 1 listener; 12 additional broadcasts. These are isolated
telemetry metrics, not all Worker traffic, DO CPU duration, or D1 billed rows.
Owner crash recovery by last valid lease expiry (9s) in ideal virtual-clock
test with active standby. Without WS, HTTP election retries; timing depends
on connection/clock/background timers. Paused owner can cause a temporary
paused overlay until standby takes ownership. Verify actual RuneLite overlay
and real browser behavior before production release; no live measurement yet.

## Migration & rollback
Single additive ALTER TABLE reporter_id TEXT in migrations-realtime-a3b, with
separate Wrangler config and bookkeeping. CI only applies to isolated local DB.
Before any production migration: owner approval, recheck actual table and
column absence, backup/recovery point, run via authorized atomic migration
tool, verify old row preserved and new nullable column. Do not reuse expired
A2b credentials or introduce access without approval.
Candidate requires successful A3a live test and owner approval. For rollback
disable reporter readiness + WS flags and restore A3a build first; leave the
extra column in place. Optional removal only after all older readers/writers
are gone, separate approval. Rollback to A2b also safe.
