# D1 migration rehearsal (stage 67)

Scope: optimization/request-reduction only. No remote D1 commands or production deployment are authorized.

## Preflight
Use a disposable local D1 database or SQLite fixture, never the production binding. Obtain an authorized sanitized schema snapshot for a later staging rehearsal. Record table definitions, indexes, row counts and integrity checks; back up the isolated database before applying changes. All five readiness flags must be absent or false.

## Apply
Apply migrations 0001 through 0005 in numeric order. Before enabling flags, inspect PRAGMA table_info(radio_queue) and PRAGMA table_info(clue_skip_balances). If queue_position is absent, use the existing moderation initialization helper (verify the base radio_queue exists). If hard_balance is absent, add it with ALTER TABLE clue_skip_balances ADD COLUMN hard_balance INTEGER NOT NULL DEFAULT 0. Never run these ALTER statements blindly. Verify columns, indexes, primary keys and singleton status rows; compare existing records and run PRAGMA integrity_check. Repeat migration rehearsal to check idempotence.

## Activation in isolation only
Set RADIO_HEARTBEAT_SCHEMA_READY, RADIO_MODERATION_SCHEMA_READY, RADIO_SKIP_SCHEMA_READY, RADIO_PAIRING_SCHEMA_READY and CLUE_WALLET_SCHEMA_READY to the string true in the isolated test environment. Run backend regression and browser audit. Compare HTTP status, JSON, cookies and no-store headers for paired and unpaired clients, revoked pairings, vote status and voting, heartbeat, wallet balance/draw/use. A real RuneLite build must additionally be tested against a staging endpoint before release approval.

## Rollback
First disable all five flags (or only the affected flag if the failure is isolated). Restore previous application version if necessary. Additive tables and columns should remain in place; do not DROP them or restore an old snapshot over newer user data. In the disposable rehearsal only, restore the preflight snapshot if destructive recovery needs testing. Production recovery requires a separate authorized plan and reconciliation of writes since backup.

## Evidence
Baseline commit 1414fd72b12a33da4968ed81621cc8ec4161f5ee: backend 132/132, browser 4/4.
SQL counts from isolated tests: heartbeat 12→6, moderation initialization 4→0, skip status 7→5, paired nick 4→1, clue balance 4→2. These are statement counts, not measured D1 billing or total production traffic.
Backend: https://github.com/zlotych30/Miednica/actions/runs/50439540932
Browser: https://github.com/zlotych30/Miednica/actions/runs/50439540908
