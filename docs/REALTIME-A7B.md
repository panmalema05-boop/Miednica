# A7b — event-driven private status
Base and rollback: A7 commit 1f1a8ed2f538133807a2b19a52d0943a8035b57b.
Independent opt-in from the A7 candidate. No production config, migration,
plugin build/code/config, or public radio playback changes.

## Mechanism
- Reuse the already-open unscoped radio WebSocket. A server capability frame
  (auth-status-ready) enables event mode; merely opening a legacy socket
  does not. A7b does not create another socket or periodic WebSocket ping.
- No role, cookie, hash, expiry or identity is sent over the websocket.
  On actual logout deletion or successful DJ password reset, a generic
  auth-status-invalidated frame is published via internal RPC after D1 write.
  Client attempts to publish are rejected by the existing message gate.
  Login and logout in another tab use a constant native BroadcastChannel hint;
  no session or role is shared or persisted. Login does not fan out globally.
- Private GET /api/admin/status preserves the JSON body. On this opt-in path
  the query reads the existing expiry column rather than token_hash, with
  the same bound hash and expiry predicate, admin precedence and DJ schema
  fallback. A no-store/Vary: Cookie header gives an expiry delay (milliseconds)
  for this browser's session only; no extra query. A one-shot timer refreshes
  on expiry, not a periodic poll. Visibility return, page restoration,
  login/logout, password reset and reconnect also revalidate.
- No status interval when the capability, last successful response and local
  channel are healthy. If the socket is unavailable, capability absent,
  the private read fails, deadline header absent/invalid, or BroadcastChannel
  unavailable, retry every 60s while visible. Hidden tabs schedule no polls.
  One in-flight status refresh, coalesced follow-up when invalidated mid-read.
- Status changes update radio controls and site admin/chat UI. The opt-in
  HTTP news login uses server authentication only; the old offline fallback
  is not used on an HTTP site in this profile. UI failure removes role controls.
  All protected actions still independently verify D1 authorization.
- Notification is best-effort, as with existing realtime events. A silent
  network failure or out-of-band direct D1 edit can leave UI stale until
  disconnect, focus, expiry, or explicit refresh; no stale UI can authorize
  server writes. No global session scans or new keepalive traffic.

## Isolated measurements
Steady-state 60s per visible paired DJ tab, excluding initial/reconnection/
expiry/mutation-triggered reads. Actual SQLite statements used for status
workload, virtual scheduler timing; not D1 billed rows or production charges.

| Users/tabs | A7 HTTP & SQL | A7b healthy HTTP & SQL | A7b fallback HTTP & SQL |
|---:|---:|---:|---:|
|1|6|0|1|
|10|60|0|10|
|25|150|0|25|
|50|300|0|50|
|100|600|0|100|

100% periodic reduction healthy; 83.3% on fallback. Anonymous status checks
already use zero D1 SQL. Initial/reconnect and actual auth changes still
cause requests, and a global revoke may fan out one hint per socket.
No change to the polling intervals of chat or radio. User-facing browser
results and Cloudflare dry-run must be reviewed before release.

## Validation
Baseline A7: 213 Node tests. A7b: 223 passing Node tests, static checks and
candidate local frontend build passed. Tests isolate SQLite data, validate
unexpired sessions, expiry and admin precedence, revocation after logout/
password change, unauthorized mutation, no-cache and private deadline,
strict WS frames, fallback, reconnect, hidden tabs, two-tab invalidation,
races and 1/10/25/50/100 user calculations. Local Chromium unavailable
(launcher points to missing executable); isolated Chromium smoke is
provided for CI. No production testing or deployment.

## Rollback
Restore wrangler.realtime-a7.candidate.jsonc: backend
AUTH_STATUS_EVENTS_ENABLED absent/false AND frontend profile
radio-presence-reporter-auth. That restores the A7 10s visible/zero hidden
scheduler. Status JSON stays compatible across versions. No D1 migrations
or plugin changes to reverse. Keep main and A7 branch untouched.
