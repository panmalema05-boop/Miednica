# R87: public snapshot & drop screenshot reuse (candidate)

Base: dd5d1c9fb3b4b2538ca15ab4a746daa6b879d078 (includes R86b 136527f2e549540ab3bd8ad9973184395904da9d).
No production, main, RuneLite or D1 schema changes.

- GET /api/public/snapshot?include=announcements,boss,board,calendar: version 1,
  resources keyed by the requested subset. Each entry is {ok:true,data} or
  {ok:false,status}. GET only; exact allowlist, no duplicated or arbitrary keys.
  Uses the existing public handlers with fresh anonymous requests; no caller
  headers, cookies, or arbitrary query strings. The response is no-store.
  Existing endpoints and their contracts are unchanged.
- OSRS_PUBLIC_DISCORD keeps individual schedules, Web Locks, channel validation,
  single-flight and manual reads. Network misses within 25 ms share a request
  only if at least two resources are waiting. Otherwise use the original URL.
  Invalid/failed parts fall back independently; absent/non-JSON endpoint disables
  attempts for that document. Manual reads bypass the batch. No speculative D1
  reads or changes to timers. The existing profile flags still gate consumers.
- Gallery (clan-achievements.js): retain individual rendered screenshot nodes for unchanged
  metadata and admin role, even when other cards change. Remove stale cards and
  previews; retry broken images and rebuild disabled delete controls. Images
  retain existing stable URLs and HTTP max-age=60; no persistent client cache or
  longer retention after deletion. Changed cards are rendered normally.
- Diagnostics now label the aggregate endpoint separately. A batch of 2–4 reads
  uses 1 browser request instead of 2–4 (theoretical, not measured). Single
  requests are unchanged in count. Backend reads per resource are unchanged.
- Rollback: revert R87 commits in reverse order; do not reset or force-push.
  Revert frontend first if rolling back the endpoint independently.
- Verification pending owner approval: isolated Worker route contract, partial
  failures, legacy endpoint parity, credentials omission, manual refresh,
  visibility/cadence, multiple tabs, old backend fallback, gallery unchanged/
  changed/error/delete/admin state, Chrome and Firefox, HTTP/D1 measurement
  with active radio at 1/5/10/25/50/100 users. No regression tests executed.
