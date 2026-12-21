# Mennica Radio

Owner: public/js/radio.js, radio.css, radio-legacy.css and radio-bans module. Root #mennicaRadioDock. Owns YouTube player, queue, skip, clock offset, drift correction, listener presence, DJ/admin state and RuneLite pairing. Cross-module coupling: window.OSRS_AUTH_CHAT.setDJChatAccess; chat calls radio auth refresh. Preserve YouTube global callback, localStorage listener ID and tab-presence key, BroadcastChannel pairing and URL pairing code. Polling: state 3s, admin 10s, listener presence 15s, playback synchronization 2s plus other player timers. Do not alter cadence without synchronization tests. API domains /api/radio, /api/clue, /api/admin/status, /api/admin/dj-password. Worker is authorization authority. Test queue, skip, pause, power, multi-tab presence, reconnect, DJ permissions and plugin pairing before structural changes. No production mutation in automated fixtures.

Radio initialization is guarded on #mennicaRadioDock after the required form is found. Duplicate script execution must not create another listener identity, BroadcastChannel, player callback or polling loop. Playback, pairing, presence and polling cadence remain unchanged.

Radio child lookup helper now resolves IDs within #mennicaRadioDock. All 39 literal IDs (including root) verified against the aside markup. Floating art stays within the dock DOM even in the popover top layer. No playback or timing changes.

Pure display formatting extracted to radio-format.js, loaded immediately before radio.js. OSRS_RADIO_FORMAT.formatTime preserves existing minute:second output including minutes above 59. No DOM/network dependencies.

radio-api.js owns response decoding only (OSRS_RADIO_API.readApi). Existing status handling, JSON parsing and Polish errors are preserved verbatim. It does not issue requests. Load before radio.js.

radio-clock.js exposes pure expectedPosition(track, clockOffset, now). The coordinator supplies the current clock and track. Paused and running position calculations retain the original arithmetic; drift thresholds and polling are unchanged.

radio-layout.js owns pure dock size clamping. The coordinator passes viewport dimensions explicitly. Original minimum and maximum bounds are retained, including legacy behavior on extremely small viewports. No CSS or pointer handling changes.

radio-presence.js owns browser-tab presence bookkeeping with explicit storage and clock dependencies. The 45-second expiry and fallback behavior remain unchanged. Network reporting stays in radio.js.

radio-chests.js owns chest panel toggles and balance normalization. The coordinator supplies scoped DOM lookup and retains draw requests, cooldowns and server-authoritative state. Existing limits (3 standard, 1 hard), labels and nested panel behavior are unchanged.

radio-queue.js renders queue rows into an explicit list element. It receives state, permissions, balances and action callbacks; it owns no requests, timers or playback state. Existing classes, labels, ordering and action availability are preserved.

radio-pairing.js owns pending pair code, BroadcastChannel and confirmation lifecycle. It receives a live enabled-state getter, client ID and API/feedback callbacks. Existing channel name, request body and URL cleanup are preserved. The confirmation prompt also explains public chat access under the RuneLite nickname. Successful confirmation issues a separate HttpOnly chat cookie without changing the radio client ID, plugin payload or playback. See chat.md.

radio-auth.js binds the DJ password form using injected scoped DOM lookup, response decoder, feedback and refresh callback. The existing endpoint, validation and session-refresh behavior remain unchanged. The coordinator still owns role state and chat access; Worker remains authoritative.

radio-playback.js isolates drift correction using explicit player, track identity, clock, thresholds and correction callback. The coordinator retains track loading, player lifecycle and timer ownership. Cooldown, thresholds and seek behavior are unchanged.

radio-controls.js renders current-track skip controls from explicit state and scoped DOM lookup. Vote rules, earned skip visibility and hidden DJ control are preserved. Requests and playback remain in the coordinator.

radio-track.js renders current track metadata and administrator buttons using scoped DOM lookup and injected action callbacks. No network, player or authorization state is owned by this module.

radio-progress.js paints elapsed time and progress from an injected player, track, scoped DOM lookup and formatter. The coordinator retains the original 250 ms timer and player lifecycle.

radio-telemetry.js reports matching track progress to RuneLite using injected player, track, playing-state getter and transport. The original one-second interval, endpoint and payload are preserved; the coordinator owns scheduling.

## A7b candidate
The radio uses its existing direct WebSocket for opt-in generic auth invalidation and capability confirmation. Private HTTP status has a per-session expiry delay header; a visibility-aware scheduler falls back to 60s when capability or status validation is unavailable. The same-document server status updates radio and admin/chat controls; no private data crosses BroadcastChannel. See docs/REALTIME-A7B.md.

## A8b candidate
Healthy state reconciliation 60s; immediate invalidation and focus return,
3s fallback on socket/HTTP failure. Confirmed idle/empty radio only defers
presence to a 60s safety check; active leases still renew every 15s, expiry
45s. Existing shared successful heartbeat helper is opt-in. No private radio
snapshot shared. See docs/REALTIME-A8B.md for measurements and rollback.

## A9b candidate
Exact zero idle heartbeat and zero/empty snapshot avoid redundant status
reconciliation only after existing atomic count checks. Public-snapshot
private track/queue votes read together within one private request; no
change to shared data, session or authorization. Optional pairing/order
indexes are separately rehearsed; no automatic migration or timing change.
See docs/REALTIME-A9B.md for flags, prerequisites, results and rollback.
