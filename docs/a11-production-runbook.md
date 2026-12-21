# A11 production release runbook

No deployment authorized by this document. Tested candidate: 8d1fd8ce0ff92ecd900d1fc0220ffc3c486f34fd; CI 50830342306.

## Preconditions
Confirm live Worker version a3f4f3fd-1285-415d-8342-fb003e629ca4 still active; compare live bindings and variable values with repository config. Confirm local SQL backup and checksum, Time Travel bookmark validity, and no intervening production changes. Do not upload SQL backup. Schema definitions and idle counters were inspected; restore rehearsal and live RuneLite verification remain outstanding. No new D1 migrations or optional A9b indexes in this release.

## Release (only after separate approval)
Use pinned tested commit in clean checkout. Run npx wrangler@4.176.0 deploy --dry-run --config wrangler.realtime-a11.production.jsonc first. Verify target account, Worker, D1 and existing routes, secrets and migration tag. After approval only, run npx wrangler@4.176.0 deploy --config wrangler.realtime-a11.production.jsonc. Record resulting version. Do not modify RuneLite. Verify page, radio, queue, votes, DJ/admin revocation, pairing, achievements, Discord, roster and Boss Week. Measure HTTP and D1 for 1/5/10/25 users separately; distinguish measured from modeled values.

## Rollback
On critical regression stop rollout. In Cloudflare Deployments select previously confirmed active version a3f4f3fd-1285-415d-8342-fb003e629ca4 and roll back. Verify actual active version and settings; do not assume rollback clears retained variables. Restore prior live values if needed; repository baseline for changed flags is:
- RADIO_PAIRING_SCHEMA_READY: false
- RADIO_SKIP_STATUS_EXACT_READY: false
- CHAT_ADMIN_READ_OPTIMIZED: absent (disable explicitly if retained)
- AUTH_STATUS_EVENTS_ENABLED: absent (disable explicitly if retained)
- ACHIEVEMENT_READ_FIRST_ENABLED: absent (disable explicitly if retained)
- RADIO_EMPTY_STEADY_READY: absent (disable explicitly if retained)
- RADIO_PRIVATE_VOTES_COMBINED: absent (disable explicitly if retained)
- RADIO_PLUGIN_STATUS_ATOMIC_READY: absent (disable explicitly if retained)
- DISCORD_FEED_SCHEMA_READY: absent (disable explicitly if retained)
- PUBLIC_CLAN_READ_FIRST_ENABLED: absent (disable explicitly if retained)
- RADIO_PRESENCE_ALARM_ENABLED: absent (disable explicitly if retained)
If version rollback unavailable, use clean checkout of 3bd4b8012afdcf04170eb224eb822922291b3840 and verified prior production config, with new flags explicitly false if retained. Verify bindings before any deploy. Do not restore D1 automatically: restoration loses later writes. Database restoration requires separate approval and assessment of data loss. Recheck all critical features and monitor errors.

## Limits
Dry-run and isolated rollback build are not a live deployment or live rollback test. No production operation has been performed by this runbook.
