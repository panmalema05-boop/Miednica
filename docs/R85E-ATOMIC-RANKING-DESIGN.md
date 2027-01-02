# R85e — atomic ranking candidate

Use a D1 transactional batch, not a process-local mutex. Preserve existing weekly and monthly leader semantics, including weekly reset bounds and equal-value tie ordering.

A candidate batch can use a dedicated event-key receipt table as a transaction-local guard: insert a receipt only for a newly inserted canonical achievement, then update both rankings and delete the receipt within the same batch. The first receipt statement must immediately follow the achievement INSERT and use SQLite changes() only if D1 batch guarantees the same connection and statement ordering. Never infer ownership from last_insert_rowid alone. If this guarantee is not established by isolated tests, reject the design.

Previous-leader initialization must occur inside the same transaction before the achievement insert, and must be skipped for duplicates. An alternative is an AFTER INSERT trigger with previous-leader queries excluding NEW.id; this needs explicit handling of Warsaw week/month bounds and existing reset semantics. Do not install such a trigger alongside the legacy ranking update path.

Acceptance: same-key and different-key same-message concurrent reports yield one canonical event and one increment for a new leader; sequential distinct equal-value drops retain legacy semantics; monthly non-leader and weekly non-record drops do not increment; missing historical leader counters are initialized correctly; failed transaction leaves no partial receipt or counter; resets and boundaries tested. Compare statements and rows written with R85b.

No schema migration, production activation, or runtime changes in this design commit. Rollback is a normal revert. Keep plugin unchanged.
