# A2b: manual exact-count migration (NOT an automatic deployment step)

A2a is active in production as of fa08446e. Production preflight showed
radio_listeners(client_id TEXT PRIMARY KEY, last_seen INTEGER NOT NULL), the
last_seen index, heartbeat tables, no exact-count table/triggers, and status
singletons present. Refresh the read-only preflight immediately before applying.
The reported 2 physical listener rows do not necessarily mean 2 active listeners.

## Safety and authorization

Do not deploy the A2b candidate or run any remote command without separate
owner approval. No Cloudflare credentials are needed in this repository or CI.
The operator uses their own authorized Wrangler session. Record current Worker
version and a D1 Time Travel bookmark/backup first; do not restore a live DB
merely to roll back feature flags (would lose unrelated writes).

The separate config points only at the existing DB and one migration directory,
with its own bookkeeping table. It has no deployable Worker entry point. The
single SQL file is identical to scripts/radio-exact-count-schema.mjs.
Wrangler migrations apply rolls back a failed migration, including DDL. Do not
paste four independent statements in the console while listeners write.
Cloudflare docs: https://developers.cloudflare.com/workers/wrangler/commands/d1/#d1-migrations-apply

## Operator procedure after approval

From a clean checkout of optimization/realtime-a2 (at the tested migration commit),
with Wrangler 4 and authorized Cloudflare access, first list migrations:

    npx wrangler@4 d1 migrations list DB --remote --config wrangler.realtime-a2b-migration.jsonc

Only 0001_radio_listener_exact_count.sql should be pending. Review database
identity, then run manually (no --force):

    npx wrangler@4 d1 migrations apply DB --remote --config wrangler.realtime-a2b-migration.jsonc

After success, verify with one SQL statement in D1 Console:

    SELECT
      (SELECT COUNT(*) FROM radio_listeners) AS physical_rows,
      (SELECT count FROM radio_listener_exact_count WHERE id=1) AS tracked_rows,
      (SELECT COUNT(*) FROM radio_listener_exact_count) AS counter_rows,
      (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger'
        AND name IN ('radio_listener_exact_insert','radio_listener_exact_delete')) AS triggers,
      (SELECT COUNT(*) FROM sqlite_master WHERE type='index'
        AND name='idx_radio_listeners_last_seen') AS expiry_index;

Expected: physical_rows = tracked_rows, counter_rows = 1, triggers = 2,
expiry_index = 1. Repeat after normal joins/leaves. No user identifiers returned.
If mismatch, stop, leave A2b flags OFF, investigate; don't repair by independently
changing the count. Physical rows include expired leases until cleanup.
A2b applies expiry before using the exact counter. Do not remove the expiry index
or enable the optional expiry guard in this release.

## Rollout and rollback

Migration alone leaves A2a behavior and RuneLite untouched. After checking parity
and owner approval, compare the A2b candidate against current main and enable the
six A2b flags and radio-presence build; keep A0 migration tag and HTTP fallback.
Verify real joins, explicit stops, background/reconnect, expiry, queue and votes,
RuneLite notifications and HTTP fallback, then compare Cloudflare counters.

For feature rollback, revert config/build to A2a (fa08446e), not an old D1 snapshot.
Leave additive table and triggers installed so concurrent old/new Workers remain
compatible. Any later schema removal is a separately approved atomic operation
after all A2b readers are gone. No data migration or deletion of listeners.
