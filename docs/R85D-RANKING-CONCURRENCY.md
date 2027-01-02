# R85d ranking concurrency release gate

Evidence: R85b run 53234671354, basic artifact 18438909680.
96 scenarios: 67 pass, 29 fail ranking assertion. Canonical count, HTTP status and duplicate count match expectations. All 24 ideal-election cases pass.

Failures by mode/skew: baseline true 10, fast-exact true 10, message-dedup false 4, message-dedup true 3, baseline false 1, fast-exact false 1.

Concrete case: 5 witnesses, same timestamp, message-dedup, message index enabled: one canonical event, weekly example player count 1, monthly count 2. This is a genuine counter inflation, not a deduplication failure. The previous-leader INSERT OR IGNORE can race with the successful insert's subsequent increment. The same issue is observed in baseline and fast-exact.

Weekly entry_count is not a count of all drops: only a newly inserted current top event qualifies. Concurrent distinct events with equal values can therefore legitimately yield fewer weekly entries than canonical events. Do not weaken the one-canonical-event assertion or interpret all 29 failures as identical defects.

Release gate: no production activation until a targeted regression proves one canonical event cannot inflate either counter, and sequential historical ranking semantics are preserved. Compare baseline and optimized modes. Test concurrent same-key and different-key same-message reports, distinct events, existing leader with missing counter, resets and ties.

Candidate design: make leader initialization and increment conditional on an atomic, canonical-event-specific ranking update; evaluate D1 batch or transactional trigger semantics before implementation. Do not introduce a global lock, extra polling, destructive migration or silently change ranking semantics. Measure added statements and writes. Keep rollback isolated. No production or plugin changes in this audit.
