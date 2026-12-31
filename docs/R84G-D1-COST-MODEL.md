# R84g2 — D1 cost model (not measured)
Source: src/routes/achievements.mjs, achievementReportResponse and authenticated fast duplicate branch.
Assumptions: schema ready, fast duplicate enabled, same eventKey, valid pairing, existing row, sequential arrival.
Witness duplicate: one pairing SELECT and one event-key SELECT; no ranking writes. Owner shareable duplicate may add one UPDATE and one SELECT for Share. ACK is separate from D1.
For N reports before election and P after election, assuming one initial insertion and remaining reports are witnesses, avoided duplicate statements = 2*(N-P). Initial insertion cost cancels. Concurrent misses can enter normal insert path; owner Share must never be suppressed.
| N | P (ideal) | avoided SQL statements |
|---:|---:|---:|
|1|1|0|
|5|1|8|
|10|1|18|
|25|1|48|
|50|1|98|
|100|1|198|
SQL statement counts are not billed D1 rows read/written. Measure meta.rows_read and meta.rows_written separately on isolated D1, with owner Share, concurrent arrivals, disabled flags, missing ACK and distinct event keys. No production rollout or test execution authorized by this document.
