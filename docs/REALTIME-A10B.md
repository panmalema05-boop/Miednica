# A10b — combined opt-in regression candidate

Exact source/config rollback: A9b `0099b1f45a509292ea6670c8350ff117eb3bf5f2`.
A10b combines A4–A6 with the existing A7/A7b/A8b/A9b opt-ins. All code,
frontend build profile, API contracts, production config, migration files
and RuneLite files are unchanged. Only a disposable local configuration,
tests and documentation are added. No production config is supplied.
Never deploy this candidate; no production account, database, secret,
Discord ID or deployment credentials are used.

## Configuration delta and prerequisites

| Flag | Required verified schema / behavior |
|---|---|
| RADIO_PAIRING_SCHEMA_READY | 0004 pairing/nick/revocation tables; complete and valid existing data |
| RADIO_PLUGIN_STATUS_ATOMIC_READY | pairing readiness + listener table and state; atomic post-expiry query |
| RADIO_SKIP_STATUS_EXACT_READY | existing 0003 skip table/index + exact count singleton and insert/delete triggers |
| DISCORD_FEED_SCHEMA_READY | full discord_event_posts schema including author_avatar_url, existing created/id index |
| PUBLIC_CLAN_READ_FIRST_ENABLED | public header/roster/boss reads; recognized missing schemas bootstrap as before |

All A9b guards retained; no additional optional flags or automatic indexes
enabled. Pairing readiness also affects legacy roster/boss/achievement
ingestion initialization. Existing Node tests cover the original plugin
routes and the combined fixture exercises original request/response shapes.
Verify actual schema definitions, constraints, consistency and data on a
separate representative database before considering any release; fixture
preparation does not establish production readiness. A9b optional indexes
are separately applied and reverted in the local fixture only.
The public Discord feed still requires verification of webhook ingestion on
a representative independent environment. No live Discord messages sent.

## Measurements and rollback

Same warm binding, seeded radio playing with one queue entry, paired
browser, fixed time, one each of plugin status (including existing nick),
skip-status, radio GET, Discord board, header, roster, Boss Week, chat and
admin/DJ status, per independent synthetic user. Sequential calls; no
unrealistic public coalescing savings counted. Identical JSON, status,
cache, private headers and cookies, no row changes. Optional index schema
restored after index rehearsal. Test both forged and revoked sessions,
private identity separation, unauthorized actions and absent pairing.

| Users | HTTP (before/after) | SQLite SQL A9b/A10b | Rollback |
|---:|---:|---:|---:|
|1|9/9|33/21|33|
|5|45/45|165/105|165|
|10|90/90|330/210|330|
|25|225/225|825/525|825|

36.36% fewer SQL instructions in this combined workload. No new HTTP
reduction: A8b/A9b schedules unchanged (178/hour per independent idle
visible browser, excluding events/startup and external requests).
This is a fixed request workload, not hourly live total. Local
D1 runtime additionally records rows_read/rows_written separately; fixture
size, history and indexes affect these values. No claim about billed
production usage. All A9b indexes are optional and not migrated.

Explicitly set all five flags above to "false" or restore A9b candidate
config and original A9b commit. Existing A7b/A8b/A9b optimizations remain
enabled. No production SQL rollback needed. Rollback only indexes actually
added in an approved isolated exercise, not existing equivalent indexes.
No secrets, production migrations or DO lifecycle changes. Review all
CI and compatibility results before requesting a separate release decision.
