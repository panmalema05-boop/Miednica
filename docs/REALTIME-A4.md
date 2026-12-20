# A4: RuneLite status and skip-query reduction
Base: 3bd4b8012afdcf04170eb224eb822922291b3840 (A3b release).
A3b live browser/plugin verification remains outstanding. Do not deploy A4 until
that is confirmed and the owner separately approves. No plugin source edits.

The candidate changes three flags only. RADIO_PAIRING_SCHEMA_READY skips
repeated DDL for pairing/nick/revocation tables; the status route now honors
that existing flag. RADIO_PLUGIN_STATUS_ATOMIC_READY batches the unchanged
expiry cleanup with a single presence/current-track read; no new cache, expiry
window, auth token, or API response fields. RADIO_SKIP_STATUS_EXACT_READY
reuses the existing exact counter and existing atomic skip-status path.
Unchanged nick writes already used a conditional UPSERT; keep it (rather than
a cached decision that could race a nickname change or revocation).
No new Durable Objects, D1 objects, migrations, or HTTP client changes.

## Local isolated SQLite measurements
One serial request per synthetic paired user to each endpoint; production-like
flags (expiry guard off), stable existing nick, active listener, current track.
Counts include one statement for each DDL invocation; batch is one modeled
D1 API round trip. Not actual Cloudflare billable rows or latency measurements.

| Users | Status with nick SQL before/after | Status without nick SQL | SKIP status SQL |
|---:|---:|---:|---:|
|1|9/4|5/3|5/3|
|10|90/40|50/30|50/30|
|25|225/100|125/75|125/75|
|50|450/200|250/150|250/150|
|100|900/400|500/300|500/300|

Stable status with nick: 9 to 4 SQL, 9 to 3 modeled round trips.
Status without nick and SKIP status: 5 to 3 SQL, 5 to 2 round trips.
HTTP unchanged (one request per call); stable writes already zero.
Nickname change still writes, and revoke/unknown pairs return no identity data.
Exact 45-second boundary, expired cleanup, trackChanged, missing track, own
vote privacy, malformed requests, and reverting flags exercised locally.

## Before release
Verify live A3b first. Read-only inspect sqlite_master and PRAGMA table_info
for radio_plugin_pairings, radio_plugin_nicks, radio_plugin_revocations,
radio_listeners, radio_listener_exact_count (including singleton/trigger
parity), radio_state and radio_skip_votes (including track index). Compare
with actual application schema and required primary keys; stop if mismatched.
No migration should be needed if these existing objects are valid.
Do not enable pairing flag based solely on a successful mock test.

Rollback: restore A3b root config (all three A4 flags false/absent), or revert
A4 code too. Nothing to remove or restore in D1. A3a rollback point remains
backup/2026-12-20-przed-wspoldzieleniem. No production deployment by this branch.
