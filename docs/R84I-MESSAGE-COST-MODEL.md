# R84i4c — analytical cost model (not measured)
Assume identical local receipt times, identical roster, no owner, first witness at 1000ms, subsequent witnesses spaced by step=min(750,floor(2500/max(1,N-1))). ACK latency L includes HTTP, D1 and WebSocket delivery. Idealized POST count min(N,ceil(L/step)); ties may add one. No ACK gives N. Owner always sends immediately; mixed versions, roster changes, stalls and unmatched early ACK can increase counts.

| N | step ms | L=100ms | 250ms | 500ms | 1000ms | 2000ms |
|---|---|---|---|---|---|---|
| 1 | 750 | 1 | 1 | 1 | 1 | 1 |
| 5 | 625 | 1 | 1 | 1 | 2 | 4 |
| 10 | 277 | 1 | 1 | 2 | 4 | 8 |
| 25 | 104 | 1 | 3 | 5 | 10 | 20 |
| 50 | 51 | 2 | 5 | 10 | 20 | 40 |
| 100 | 25 | 4 | 10 | 20 | 40 | 80 |

Sequential content duplicate with fast exact-key lookup enabled: pairing SELECT, exact-key SELECT miss, recent-message index SELECT, canonical-row SELECT = four SQL statements, plus optional owner Share UPDATE/SELECT. Exact duplicate remains two SELECTs. With fast exact-key lookup disabled content duplicate uses three SELECTs plus any lazy schema work. First insert adds recent-message lookup and indexed conditional insert; index maintenance has a write cost. SQL statement counts are not billed D1 rows. Concurrent misses may still perform ranking reads before the conditional insert; no measured savings claim. No new polling. Five-second window cannot guarantee exactly-once for delayed or genuinely repeated identical messages. Validate index plan and billed rows on isolated D1 before activation.
