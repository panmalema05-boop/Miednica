# Backend module boundaries

worker.js remains the Cloudflare Worker entry point and owns routing. Preserve all HTTP contracts, D1 queries and authorization checks during extraction.

## Warsaw calendar
src/warsaw-calendar.mjs exports getWarsawWeekBounds(now) and getWarsawMonthBounds(now). These are pure calendar calculations with an optional epoch-millisecond clock input and return UTC epoch-millisecond start/end bounds for Europe/Warsaw. Existing algorithms are moved unchanged. Unit tests cover daylight-saving transitions. No database or network access.

## Authentication primitives
src/auth.mjs owns cookie parsing and formatting, SHA-256, PBKDF2 password derivation, and server-side admin/DJ session checks. Existing SQL, cookie attributes, iteration count and role precedence are unchanged. Login and password routes remain in worker.js. Tests use synthetic credentials and mock D1 only.

## Wise Old Man routes
src/routes/wom.mjs owns GET /api/wom/activity and GET /api/wom/name-changes. Returns null for unmatched requests. Upstream URLs, response limit, error messages, status codes and cache headers are unchanged. Tests inject upstream fetch; no live service is contacted.

## Chat routes
src/routes/chat.mjs owns /api/chat GET, POST and DELETE. Uses shared isAdmin and chat-identity.mjs; preserves public history, 40-message limit, chronological output, admin-only moderation, 140-character validation and a three-second per-author rate limit. POST also accepts paired chat sessions, never a caller-provided identity. GET includes private X-Mennica-Chat-Nick only for an active session; array body unchanged. See modules/chat.md for cookie, one-time re-pairing, D1 storage, authorization and regression contracts.

## Discord public feed
src/routes/discord-feed.mjs owns GET /api/discord/events. Existing schema checks, query, limit, attachment parsing and CORS/cache headers are unchanged. Incoming Discord webhook remains in worker.js for separate review. Tests use mock D1.

## Discord incoming webhook
src/routes/discord-webhook.mjs owns POST /api/discord/events/webhook. Secret verification, channel filtering, payload size, attachment/avatar normalization, upsert and retention are moved unchanged. Tests use synthetic secrets and reject invalid requests before D1 access. Live webhook delivery is not tested.

## Achievement storage initialization
src/storage/achievements.mjs owns the existing lazy D1 initialization sequence. All SQL statements and ordering are preserved, including the legacy radio_plugin_pairings dependency. No migrations or production data changes. The worker retains a request-local wrapper. Unit tests capture statements using mock D1.

## Weekly statistics reset
src/routes/weekly-reset.mjs owns POST /api/admin/clan/weekly-reset. Admin authorization, three supported modes, storage initialization, SQL and response contracts remain unchanged. Unit test verifies unauthorized requests cannot reach D1.

## Achievement event and statistics routes
src/routes/achievements.mjs owns public GET /api/clan/achievements and RuneLite POST /api/clan/achievements/events. Existing statistics, record updates, validation, pairing checks, deduplication and share-token logic are preserved. Screenshot endpoints remain separate. Tests use mock D1 for empty history and invalid event rejection; live RuneLite and populated D1 require integration verification.

## Drop screenshots and deletion
src/routes/drop-photos.mjs owns screenshot upload, image retrieval and admin achievement deletion with image cleanup. Preserves token checks, chunk ordering, retention of 12 photos and rollback logic. Mock D1 tests cover validation, authorization and chunk assembly; live upload and rollback remain unverified.

## Radio plugin telemetry
src/routes/radio-telemetry.mjs owns track-progress POST, current-track GET and listener-events GET. Origin validation, track identity, progress payload, cursor semantics, SQL and response headers are unchanged. Tests mock D1; live plugin synchronization remains unverified.

## Radio plugin pairing
src/routes/radio-pairing.mjs owns pair/start, pair/confirm, pair/status and plugin/status. Preserves five-minute pairing expiry, 45-second listener window, token hashing, origin validation and SQL. Mock tests cover invalid requests and expired pairing; live pairing remains unverified.

## Current track SKIP
src/routes/radio-skip.mjs owns plugin/skip-status, plugin/skip and browser skip. Preserves shared vote rows, unanimous threshold, guarded track transition and ban filtering. Existing ban-table initializer is injected by worker; queue-skip remains separate. Mock tests cover validation and unpaired plugin rejection; live concurrent voting remains unverified.

## Queue SKIP
src/routes/radio-queue-skip.mjs owns POST /api/radio/queue-skip. Preserves active listener validation, unanimous vote threshold, queued-only deletion and vote cleanup. Mock tests verify partial and unanimous votes without touching playback state. Live concurrency remains unverified.

## Clue wallet
src/routes/clue-wallet.mjs owns balance, draw and use endpoints. Existing cookie attributes, random draw, balance limits, SQL, refund logic and response contracts are moved unchanged. Ban-table initialization is injected. Tests mock D1; live spending and concurrency remain unverified.

## Radio admin status
src/routes/radio-admin-status.mjs owns GET /api/admin/status, preserving administrator and DJ session checks and no-store response. Anonymous response tested without D1.

## Radio listener heartbeat
src/routes/radio-listeners.mjs owns POST /api/radio/listeners. Preserves 45-second expiry, actual listener count, capped plugin announcements, guarded announcement update and existing last-listener queue cleanup. Mock tests cover validation and zero-listener transition. GET /api/radio retains its existing fallback cleanup; live concurrency is unverified.

## RuneLite event streams
src/routes/radio-events.mjs owns Discord announcement webhook and anonymous plugin events/discord-events feeds. Preserves secret validation, unconditional notification insert, optional board forwarding, retention and cursors. Mock tests cover unauthorized and empty webhook and initial cursors. Live Discord delivery remains unverified.

## Radio queue and advance
src/routes/radio-queue.mjs owns GET/POST /api/radio and POST /api/radio/advance. Preserves queue order, YouTube metadata, ban checks, wallet and vote response fields, last-listener cleanup and guarded track transition. Upstream fetch is injectable for tests. Mock tests cover invalid input, stale advance and empty queue; live playback remains unverified.

## Radio moderation
src/routes/radio-moderation.mjs owns /api/radio/bans and /api/radio/admin. Existing DJ/admin checks, ban history, guarded playback transitions and SQL batches are preserved. Tests cover anonymous access denial and route isolation; authenticated moderation and live concurrency remain unverified.

## GE prices
src/routes/ge-prices.mjs owns GET /api/ge-prices. Preserves tracked item IDs, upstream headers, cache policy and errors. Injected upstream tests cover filtering and failure; live Wiki service not tested.

## News
src/routes/news.mjs owns public GET /api/news and /api/admin/news. Preserves ordering, image validation and size limits, admin authorization, SQL and response shape. Mock tests cover public read and anonymous admin denial; authenticated writes remain unverified.

## Contest administration
src/routes/admin-trees.mjs owns /api/admin/trees. Preserves authorization, validation and paired vote/tree deletion batch. Tests cover anonymous denial and public route isolation; authenticated writes remain unverified.

## Public contest
src/routes/contest.mjs owns GET /api/trees and POST /api/vote. Preserves Discord identity verification, duplicate vote protection, ordering and paired vote/count writes. Mock tests cover list and duplicate rejection. Live OAuth and writes remain unverified.

## Header announcements
src/routes/header-announcements.mjs owns /api/header-announcements. Preserves three slots, normalization, length limits, authorization and SQL. Mock tests cover empty defaults and anonymous write denial. Authenticated writes remain unverified.

## Admin and DJ sessions
src/routes/sessions.mjs owns login/logout and admin DJ password configuration. Preserves existing first-password initialization, hashing, 12-hour expiry, secure cookies and session revocation. Tests cover invalid passwords, unauthorized changes and logout. Successful login and first-time setup remain unverified; no security policy changes in this extraction.

## Moderation storage
src/storage/radio-moderation.mjs owns the three unchanged lazy D1 initialization statements. Worker retains a request-local callback for radio handlers. Removed unused imports and unused achievement initialization wrapper. No schema migration or live D1 operation performed.

## Worker integration smoke tests
 tests/worker-integration.test.mjs imports the actual Worker entrypoint and exercises routing, anonymous authorization, asset fallback and mock D1 reads. This is not a deployed Cloudflare or real D1 integration test.


## Clan roster (display only)
GET /api/clan/roster returns the last accepted name/rank snapshot; missing snapshot returns 404 so the client can use the existing static asset. POST /api/clan/roster accepts only a current, not-revoked, pairing bearer. Every active pairing can submit the roster without additional administrator approval. No game authentication claims, no new administrative roles. D1 snapshot is written atomically, guarded by size/owner/duplicate validation and a 20% maximum decrease. See docs/modules/clan-roster.md for complete contract and rollback/release notes.
