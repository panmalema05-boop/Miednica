# R84g — D1 measurement protocol (not executed)

Run only against an isolated D1 database with synthetic pairings and CC messages.
Do not enable production flags or send Discord shares.

## Matrix
For each N = 1, 5, 10, 25, 50, 100, compare:
- Baseline: all N clients POST, exact event keys equal and then distinct timestamps.
- Fast exact duplicate path enabled.
- Message dedup enabled, all N POST concurrently.
- Reporter election: owner present / absent, prompt ACK / delayed ACK / lost ACK.

Use a fresh identical database snapshot for each case. Repeat with DROP, RAID_DROP,
PET_DROP and COLLECTION_LOG. Test distinct messages and identical messages after
the 5000 ms window. Keep all other flags and initial ranking data constant.

## Counters
Instrument D1 prepare/bind/first/all/run/batch in the isolated harness.
Count executed SQL statements (not prepare calls), and separately sum D1 meta.rows_read,
meta.rows_written and meta.changes when available. Missing metadata is unknown,
not zero. Record SQL category, request status, duplicate flag, POST count,
ACK count, and elapsed time. Do not record tokens or private messages.
Report schema setup separately from steady-state measurements.

## Assertions
- One canonical achievement per identical message within the accepted window.
- Distinct messages remain distinct; identical messages after the window can insert.
- Weekly/monthly ranking changes match a single canonical insert.
- Owner can obtain Share token even when a witness inserted first.
- No ACK before durable achievement exists; missing ACK preserves fallback.
- No new polling or production traffic.

## Reporting
For each case record N, flags, POST count, executed SQL, rows read/written,
canonical rows, ranking changes and ACK count. Compute reduction against the
matching baseline, not against an unrelated workload. Distinguish simulated
client counts from observed D1 measurements. Record unavailable counters explicitly.

Rollback: discard isolated database; disable message ACK, message dedup and
registry flags on any separately approved deployment. No deployment authorized
by this document.
