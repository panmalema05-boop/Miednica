# A7 — authenticated website reads and status scheduling

Base: ec30c541c03216dda1ba4ac93d0248217b7ebbb1 (A6). A7 is an independent
candidate from the A3b production configuration. All A4–A6 flags remain inactive.
No migration, production deployment, changes to RuneLite code/build/config, or
changes to pairing/session API contracts.

## Scope and security

- GET /api/admin/status: use the existing DJ session table directly on healthy
  schema. Retry via existing initialization only for the specific missing table.
  Admin short-circuits DJ exactly as before. No positive or negative auth cache.
- Radio ban/unban: use a verified role local to the individual HTTP handler to
  label the audit history (rather than a second administrator query solely for
  attribution). Each moderation action still checks D1; no mutation authorization
  is moved to the browser or a shared cache. Other write-path initialization stays.
- GET /api/chat: the current browser's paired nick and last 40 messages come from
  one SQL statement when a valid-format chat cookie is present. The exact existing
  pairing, nick, expiry and revocation predicate is shared with the mutation path.
  Preserve array schema/order, nick only in the no-store/Vary: Cookie header, and
  original degraded history read when identity schema or an operational error
  prevents the combined statement. No public exposure of session hashes or tokens.
- A7 frontend: use the existing in-flight same-document status deduplication.
  Visible status polls retain the 10-second cadence, even for non-privileged users.
  Hidden tabs stop scheduling status polls and request fresh status on visibility
  return; in-flight work may finish. Explicit login/logout/password requests still
  revalidate; older concurrent responses cannot overwrite a newer check. No
  cross-tab sharing or persistent storage of private role/identity data.
- No changes to public radio state, other polling intervals, or chat POST/DELETE
  authorization. UI reads are advisory; the server decides every action.

## Isolated measurements

Each synthetic paired DJ user performs one GET /api/admin/status (with DJ cookie)
and one GET /api/chat (with chat cookie) on seeded healthy SQLite tables. Count
executed statements, not billed D1 rows, network latency or account charges.
Same bodies, status codes, cache and identity headers; no persistent writes.

| Users | HTTP before/after | SQL before | SQL after | DDL before/after |
|---:|---:|---:|---:|---:|
| 1 | 2/2 | 4 | 2 | 1/0 |
| 10 | 20/20 | 40 | 20 | 10/0 |
| 25 | 50/50 | 100 | 50 | 25/0 |
| 50 | 100/100 | 200 | 100 | 50/0 |
| 100 | 200/200 | 400 | 200 | 100/0 |

50% fewer SQL statements for this specific workload. Anonymous chat/status
and administrator-only status already use efficient paths (no SQL reduction).
Ban and unban save one administrator lookup each when an admin cookie is present.
A missing DJ table costs a failed read plus initialization and retry; normal
status checks never execute DDL if the table already exists.

VM scheduler test with immediate HTTP completion: per fully hidden stationary
tab, periodic status traffic goes from 6 to 0 requests/minute; visible rate is
unchanged (6/minute), and return to visibility triggers a fresh request.
Initial/explicit refresh and already in-flight requests are outside these
periodic counts. Browser background throttling and actual activity may vary.
No claimed account-level savings or measurements against the live database.

## Verification

Run the A7 tests and existing backend suite with Node 24. Tests include 1/10/25/
50/100 users, exact before/after and rollback response parity, empty/malformed/
forged/expired cookies, missing schema, non-schema faults, nickname change,
revocation/replacement, no-cache semantics, paired/admin/DJ separation,
logout/password reset, ban/unban attribution and hidden/visible races.
The candidate dry-run is a build check, not a deployment. Real browser and
RuneLite client smoke tests are still required before any release.

## Rollback

Restore the root config (radio-presence-reporter profile with A7 backend flag
absent), or set CHAT_ADMIN_READ_OPTIMIZED=false and return to the
radio-presence-reporter build profile together. Both switches must be off to
disable the full stage. No SQL migration or row rollback is needed. The
unchanged A6 branch retains commit ec30c541c03216dda1ba4ac93d0248217b7ebbb1.
Without separate release approval, never deploy this candidate config.
