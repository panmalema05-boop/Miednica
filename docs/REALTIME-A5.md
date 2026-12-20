# A5 public Discord read reduction
Base: fb76cbd71b178f6e1ca9ea12000f384d6f64c3e8 (A4 preparation).
A5 is independently opt-in from A3b (A4 flags remain off in its candidate).
No radio telemetry, private API, plugin, production config or D1 migration changes.

Public Discord event board GET skips repeated CREATE/PRAGMA/CREATE INDEX only
when DISCORD_FEED_SCHEMA_READY is true. Webhook and its schema verification
are unchanged. Calendar already has a server-side upstream cache, untouched.
The new build profile enables tab-to-tab automatic read sharing for exactly
two public endpoints, calendar and event board, via Web Locks and
BroadcastChannel. No cookies are sent by the new reader, no private/session
data is shared, no persistent browser cache. Only successful public payloads
from network are shared, messages older than 10 seconds are rejected.
Concurrent readers wait up to two seconds for a peer; unsupported browsers,
lock errors, missing peers and timed-out waits use ordinary HTTP. Manual board
refresh always bypasses the shared read (existing in-flight guard unchanged).
Calendar links received from the channel must match the Discord event form.
Normal 5/10 minute cycles are unchanged; visibility return does not re-fetch
if a successful local load is still inside that period.

## Isolated test results
One concurrent automatic board and calendar request per synthetic tab. A
Node VM models same-origin BroadcastChannel, Web Locks and network; SQLite
executes actual board SELECT and schema statements. Separate browsers are
modeled with no shared locks/channel. Not real browser or Cloudflare billing.

| Tabs/users | Before HTTP | Same browser HTTP | Before SQL | Same browser SQL | Separate browsers SQL |
|---:|---:|---:|---:|---:|---:|
|1|2|2|4|1|1|
|10|20|2|40|1|10|
|25|50|2|100|1|25|
|50|100|2|200|1|50|
|100|200|2|400|1|100|

Separate browsers still send 2 requests per browser. Sharing only works when
automatic reads overlap and browser capabilities are available; no guarantee
for unrelated profiles or staggered polling. Visibility suppression is a
separate saving and is not included in the table. Readiness alone removes
3 SQL statements per board fetch, not 75% of total Worker traffic or costs.

## Release gates
Do not deploy until manual A3b validation and owner approval. Before enabling
the schema flag, inspect actual discord_event_posts columns, primary/unique
keys and idx_discord_event_posts_created; no migration if correct. Verify
calendar/event board rendering, manual refresh, multi-tab and cross-browser
fallback in live browser. Roll back by restoring A3b build profile and removing
or setting DISCORD_FEED_SCHEMA_READY=false. No database rollback required.
