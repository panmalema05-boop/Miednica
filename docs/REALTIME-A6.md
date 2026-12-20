# A6 public clan read-first
Base: b90ef57f65beaa96bee5142af171105e0740c8bc (A5 preparation).
The A6 candidate independently enables one flag from the A3b root config;
A4/A5 flags remain inactive. No deployment, plugin source/build, frontend,
HTTP intervals or data migrations are changed.

Only public GET routes for header announcements, clan roster and Boss Week
read the existing schema first. The legacy initialization runs on specifically
recognized missing-table errors; Boss Week also initializes absent config
row and a missing log needed for visible results. Other infrastructure errors
are not converted into schema writes. Existing admin writes and RuneLite
session/KC routes retain their original code path. No cache of private or
public results. No D1 flag verification required to self-bootstrap an empty
database, but inspect the live database and validate behavior before release.

## Isolated measurements
One read per endpoint per synthetic user with a visible active Boss Week round.
Actual SQLite statements (not billed rows or latency); fresh DB-binding
wrappers simulate cold setup, a reused wrapper simulates warm WeakSet.
Both variants return identical response bodies; no stable row writes.
The warm boss already skips setup in baseline, so only header and roster
save one statement each. Cold boss saves four setup statements too.

| Users | HTTP (unchanged) | Cold SQL before/after | Warm SQL before/after |
|---:|---:|---:|---:|
|1|3|11/5|7/5|
|10|30|110/50|70/50|
|25|75|275/125|175/125|
|50|150|550/250|350/250|
|100|300|1100/500|700/500|

Savings are 54.5% cold or 28.6% warm for this three-endpoint workload.
Actual usage depends on timing, visibility and frequency of each module.

Tests: public payload parity, no-store, exact scores/recent, empty database,
missing log/config, hidden round, non-schema failures, unauthorized admin
and original RuneLite session/KC replay behavior. No live plugin, browser
or production cost measurement.

Rollback: set PUBLIC_CLAN_READ_FIRST_ENABLED=false or restore A3b root config.
No schema or row rollback needed. Keep A3a backup intact; do not activate A6
before A3b live validation and separate owner approval.
