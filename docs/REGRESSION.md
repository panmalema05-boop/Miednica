# Regression baseline and release gate
Status: planned; no browser, API or integration tests have been executed in this documentation commit.

Use a separate preview environment with isolated test data and secrets. Never run destructive tests against production D1 or send real Discord notifications without approval. Record baseline commit, environment, viewport, date, expected and actual result, evidence and pass/fail/not run.

| Area | Required baseline and post-change checks |
|---|---|
| Shell | desktop/mobile layout, scrolling, responsive scale, console errors, missing assets |
| Radio | playback, pause/resume, queue, volume, skip voting, earned skip, DJ controls, bans, presence, resize, collapse, cross-tab and RuneLite pairing/sync |
| Chat | send/read, commands, admin/DJ access, delete, resize, collapse, radio auth interaction |
| Achievements | load, filters, drops, collection log, image previews, protected deletion on test data |
| Coffer | read and authorized update on test data; unauthorized write rejected |
| Roster/news | member ranks, ticker, announcements, empty and error states |
| Discord | event feed, webhook authentication, duplicate delivery on isolated fixtures |
| WOM/GE | successful response, empty data, external failure, recovery |
| Calculators | each tab opens, sample calculations match baseline, switching works |
| Effects | animations, popups, reduced motion, mobile performance |
| Backend | methods, status codes, response shapes, cookies, authorization, route order, asset serving |
| Isolation | changing one module leaves unrelated DOM, styles, state and API contracts unchanged |

## Proposed automation
Add static syntax checks, DOM ID/reference checks, API contract fixtures and browser smoke/visual regression tests. Use deterministic screenshots with controlled animation and mocked external data. Test mobile and desktop. Establish a passing baseline before code extraction; do not update snapshots merely to hide regressions.

## Gate
No merge into member-rank-news-ticker or deployment until relevant tests are run and results reviewed. Missing environment/access is a blocker, not a pass. Roll back via reviewed revert of the relevant commit; backup branch backup/pre-refactor-2026-12-15 preserves original code, not database contents.

## 2026-12-18 — clan rank synchronization (feature/clan-rank-sync)

Baseline website commit: e6e72b79d946cb53c5ef7e429a39c459b2ae2151. Isolated local source copies; no production DB, network or deployment. 
- Baseline Node tests: 56 passed / 59 total. Post-change: 59 passed / 62 total. All three new roster tests passed, including authorization, complete snapshot validation, shrink protection, no-op update, changes/removal and revocation. Three identical failures in both copies: paired session rejects a stale administrator roster; moderation storage retains three idempotent statements; worker preserves static asset fallback and admin rewrite. Treat these as unresolved baseline failures, not passes.
- Static checks: passed (`node tests/static-checks.mjs`).
- Existing static roster baseline: 494/494 name/rank records pass the new validator; all 12 current titles are covered by existing icon mapping.
- Browser checks: not run. Local Chromium launcher has no installed browser executable, Firefox is unavailable and the JavaScript Playwright runner is not installed. New test `tests/browser/clan-ranks.spec.mjs` and updated existing ticker and radio fixtures are ready. Verify 1080p/1440p layouts, nickname icon alignment, Firefox/Chrome ticker and radio on an isolated preview before merging.
- Release gate: blocked pending browser checks and real RuneLite build/login tests. No production deployment.

## 2026-12-18 — odznaki SVG w dwóch listach osiągnięć
Baza: 16c9c4a48953f70fcf071b8590720bfa31cc356c. Kopia zapasowa: backup-before-vector-ranks-2026-12-18.
- Nowe testy Node: 3/3 zaliczone (12 mapowań, nieznane rangi, hydratacja, jedno zapytanie, wariant domyślny WebP, zakres dwóch list).
- Kontrola składni obu JS: zaliczona.
- Inkscape 1.4: 36/36 renderów SVG (12 × 18/22/32 px); sprawdzone wymiary, niepusta grafika i plansza kontaktowa.
- Playwright: dodany test izolacji, rozmiaru i poprawnego ładowania obrazów. Nie wykonano go: lokalny Chromium nie ma binarnego pliku, Firefox i @playwright/test niedostępne. Nie potwierdzono layoutu na żywo ani 1080p/1440p.

## Korekta ikon OSRS
12 oryginalnych siatek 13×13 odczytano z WebP 104×104 (każdy blok 8×8 identyczny). Kontury zamknięte i palety sprawdzone podczas generowania SVG. Testów przeglądarkowych nie wykonano.

## 2026-12-18 — SVG ranks except the top ticker
- Baseline 2bd7fc9 and updated working copy, Node 24.24.0, `node --test tests/clan-rank-badges.test.mjs` passed 3/3 each. Updated expectations cover SVG defaults, ticker WebP, unknown ranks, delayed hydration and WOM.
- Inkscape rendered all 12 SVG assets at 23 × 23. Browser layout checks pending at 1080p and 1440p. Local Chromium executable and Playwright runner unavailable.

## 2026-12-18 — Public Chat dla sparowanych graczy
- Baza: 7d14b4b34916fe1860f1676d719ff5cfc306817b, kopia backup/pre-paired-chat-2026-12-18. Izolowana lokalna kopia źródeł i Node 24.24.0, baza testowa SQLite w pamięci, bez zapisu do produkcyjnego D1.
- Przed zmianą: 61/64 testów Node. Po zmianie: 66/69. Pięć nowych testów zaliczonych (4 backendowe z rzeczywistym SQL i 1 frontendowy z izolowanymi zdarzeniami DOM), wraz z dotychczasowymi testami chat-routes i radio-pairing-routes: 9/9. Obejmuje publiczny odczyt, serwerowy nick, ciasteczka i ich hash, brak zaufania do ID radia, limity, nieaktywną sesję radia, zmianę nicku, wygaśnięcie, odwołanie, zastąpienie, replay kodu, admin/DJ, komendy, bezpieczne przejście hasło/treść.
- Trzy identyczne niezaliczone testy bazowe: paired session rejects a stale administrator roster; moderation storage retains three idempotent statements; worker preserves static asset fallback and admin rewrite. Nie naprawiano ich w tej zmianie.
- Statyczne sprawdzenie i budowanie 3 paczek frontendowych zaliczone. Dodano tests/browser/paired-chat.spec.mjs (izolowany widok faktycznego czatu z rangami i zmianą ról, desktop/mobile); lokalnie nieuruchomiony: brak wykonywalnej binarki Chromium/Firefox i runnera @playwright/test. Pełny wizualny/prawdziwy RuneLite test pozostaje do weryfikacji. Nie publikowano na main ani nie wdrażano ręcznie produkcji.

## 2026-12-19 — shared radio heartbeat preparation
Baseline: 03cdb8c03f75a550dec917ba692961964ac099f5, optimization/request-reduction. Added an unused helper plus two deterministic browser scenarios. Previous radio UI and server source unchanged. Browser runs and request measurements not executed in this stage. No production D1 or plugin changes. Integration remains gated on explicit lifecycle handling and multi-tab tests.

## 2026-12-19 — Native realtime radio and D1 matrix
Baseline: 311675e20f5be33ae8b69bc7ab4b892ff783aa23; 147/147 Node tests and native Worker smoke passed ([backend](https://github.com/zlotych30/Miednica/actions/runs/50497350027), [native](https://github.com/zlotych30/Miednica/actions/runs/50497350020)). The new matrix adds pairing, revocation, wallet privacy, duplicate concurrent voting, queue moderation and migrated schema parity. Results must be read from its exact CI commit; no deployment or real plugin login is implied.

## 2026-12-19 — Native load audit
Baseline 14fccf7: 151/151 regression tests and both legacy/migrated native API matrices green ([backend](https://github.com/zlotych30/Miednica/actions/runs/50497989391), [native](https://github.com/zlotych30/Miednica/actions/runs/50497989464)). The new separate workflow runs native synthetic load cases, measures actual requests before/after, simulates transport failure and checks all snapshots after reconnect. The exact CI logs/artifacts establish results; do not infer production readiness from a local benchmark.

## 2026-12-19 — WebSocket telemetry lease hints
Baseline [03c9abf](https://github.com/zlotych30/Miednica/commit/03c9abf22a740fdaa5c2bc6f68ebfa1249647563). [Native prior five sizes](https://github.com/zlotych30/Miednica/actions/runs/50521601918) all passed: 100 users 278355 -> 12502 D1 reads per 65s; exact snapshot 119 -> 20 reads, simultaneous telemetry 100 -> 1 write (but 200 -> 300 reads). New deterministic 30s SQLite/actual browser JS test uses actual hub logic with simulated transport; 1/10/25/50/100 old HTTP lease requests 10/46/106/206/406 -> websocket hints 10/19/34/59/109; writes 10 throughout. Owner expiry, disconnect fallback, schema rollback tests pass locally. Actual native transport matrix extended to assert one hint per accepted sample and fanout to all sockets; check CI for completion. No production config or plugin changes. Real YouTube and RuneLite overlay freshness unverified; opt-in activation remains gated.

## 2026-12-19 — WebSocket presence / public singleflight
Baseline dfb78045e3badd445ff230bb7efeaecdcbfce14c; previous [native 5-size audit](https://github.com/zlotych30/Miednica/actions/runs/50522723317) and [D1 compatibility](https://github.com/zlotych30/Miednica/actions/runs/50522723279) passed. Local Node SQLite actual route test at 1/10/25/50/100 verifies one HTTP vs one WS renewal per listener, exact counts, unchanged pairing and own vote fields, public read does not persist, removed/expired listener never recreated, attachment rate limit after reconstruction, flag rollback. D1 statement counts are not native billing metadata. New native comparison measures actual local D1 separately in Worker and test-only DO; check exact CI result. No production config/plugin changes or real YouTube/RuneLite runtime validation.


### Stable listener heartbeat fast path
- Run `node --test tests/radio-ws-public-coalesce.test.mjs`: five sizes 1/10/25/50/100, unchanged contract/count, SQL 7→4 per stable heartbeat (HTTP and WS), one write per renewal, rollback, expired and removed session rejection, RuneLite announcements on join, drift reconciliation, queue reset at zero. No new schema or production config.
- Native load matrix logs `NATIVE_STEADY_PRESENCE_AUDIT` with old HTTP / fast HTTP / fast WS / rollback D1 counts; separate isolated burst with stopped periodic schedulers. Verify actual rows_read/written rather than treating statement savings as billing savings.

### Exact duplicate writes and radio-only fanout
- Local SQLite: controlled clock repeats identical HTTP timestamp, verifies write 1→0 per duplicate, normal renewal unchanged, exact 45s boundary, expiry, rejoin, last departure and rollback. Five sizes. Native D1 repeats the already-stored millisecond through the production UPSERT helper in a test-only metered endpoint (not an end-to-end timed browser burst); logs `NATIVE_DUPLICATE_PRESENCE_AUDIT`.
- Scoped direct socket: mocked hub matrix verifies 4 unrelated invalidations per radio-only socket avoided, radio/telemetry retained, legacy sockets and unreadable attachments fail open, rollback, scoped attachment persists through refresh/reconstruction, client query and old-server fallback; native load opens actual scoped connections alongside unscoped ones and checks delivered counts + ordered radio sentinel via actual WebSocket frames. Marker `NATIVE_RADIO_SCOPE_AUDIT`. Does not measure hosted hibernation duration/charges.

### Full opt-in browser profile audit
Successful isolated empty-site responses, idle/active presence with no actual player, mocked WS presence acknowledgements and disconnected HTTP fallback. Counts separated by scenario and unknown endpoints; existing failure fixture retained. No production/external requests. Profile test asserts default and previous staging profile unchanged and new profile explicitly gated. See docs/REQUEST-REDUCTION-AUDIT.md for measured previous native/browsers and remaining coverage gaps.

### Long-session gate (isolated)
Run the dedicated long-session workflow only on optimization/request-reduction. Four jobs independently execute the same 16-minute wall-clock scenario (off/full profile, desktop/mobile); compare totals and per-endpoint counts only after all pass. Slow modules must issue >=3 steady reads (5-minute modules), >=1 (10/15-minute modules); active presence cannot expire; manual refresh and explicit enable/disable must work. First full-profile short audit was red at 1 WS renewal/33 s on both projects; revised audit measures real gaps and exact TTL in addition to counts. No production config or application code is changed.

### Stable radio snapshot read
`tests/radio-ws-public-coalesce.test.mjs`: five sizes 1/10/25/50/100, exact response including private votes/nicks, zero steady writes, two fewer SQL statements per snapshot, existing public coalescing, flag rollback, 45s boundary, drift and empty-party queue cleanup. Native load marker `NATIVE_STEADY_SNAPSHOT_AUDIT`: compare actual HTTP + DO D1 metadata with baseline, standalone flag, combined flag and rollback; no production deployment or real billing.

### Hibernation tag routing (opt-in)
`SCOPE_TAG_LOCAL_AUDIT` measures attachment reads and list calls for four unrelated invalidations across N radio-only and N all-topic connections (N=1,10,25,50,100), including hub reconstruction, mixed legacy sockets and flag rollback. Fully tagged populations eliminate 8*N attachment reads but use 12 rather than 4 list calls; this is not a CPU, duration or billing benchmark. `NATIVE_SCOPE_TAG_AUDIT` exercises real Workerd socket tags and verifies unchanged delivery with flag off/on/off on the same connections. No new D1 operations or extra messages.

### Atomic public radio read (opt-in)
`ATOMIC_PUBLIC_LOCAL_AUDIT`: 1/10/25/50/100 parallel snapshots, SQLite five-size parity including private votes/pairing, zero writes, rollback, stopped/missing state and unavailable DO fallback. A coalesced active public read uses 2 SQL statements in 1 batch vs 3 individual statements; the entire parallel burst saves only 1 statement in the controlled singleflight fixture, not 1 per user. `NATIVE_ATOMIC_PUBLIC_AUDIT` compares exact public responses and native D1 metadata on the same isolated DO off/on/off. CI had failed to provide logs or steps on previous attempts; do not claim native PASS until confirmed. No hosted cost or latency claim.

### Exact RuneLite skip-status (opt-in)
`SKIP_STATUS_EXACT_LOCAL_AUDIT`: synthetic hashed pairings, five sizes: 6→4 SQL per active status request, no writes in stable state, same API fields including per-listener own vote, unknown token, expiry, changed track and rollback. `NATIVE_SKIP_STATUS_EXACT_AUDIT` creates synthetic pairings only on the disposable local Workerd D1 and compares measured D1 metadata off/on/off with current track. Native CI currently lacks logs on previous failures; no claim of native or actual plugin PASS until executable evidence. No changes to vote mutation endpoints.

### Queue-vote schema fast path and shared vote transition
`QUEUE_SKIP_SCHEMA_LOCAL_AUDIT`: 1/10/25/50/100 sequential votes with unanimous removal, duplicate and expired listener rejection, unchanged current playing track, legacy self-bootstrap and rollback. SQL 9N+2→7N+2; SQLite fixture measures statements, not hosted D1 rows. `RADIO_VOTE_TRANSITION_LOCAL_AUDIT`: synthetic plugin token plus website requests share the same voting table, verify own vote privacy, unanimous next track, stale requests rejected, automatic advance endpoint and last listener cleanup with features off/on. This is not a real RuneLite or YouTube playback test. Native `NATIVE_QUEUE_SKIP_SCHEMA_AUDIT` creates three disposable local-only queue entries for off/on/off with actual D1 metadata; CI failures without logs mean results remain unverified.

### Healthy polling burst audit (pending CI)
- Imported baseline `21201fda4da91e28b7dd2dab360569fedd880823`: [native load matrix](https://github.com/panmalema05-boop/Miednica/actions/runs/50611768800), 100 users HTTP 3122→1000, D1 read 290874→12502, p95 337.4→530.3 ms. Baseline 25/50 users also had higher p95. These are isolated Workerd results, not hosted costs.
- New `NATIVE_POLL_SPREAD_AUDIT` compares two 65 s healthy windows with unchanged flags and heartbeat schedule, prior timer behavior vs optional earlier phase spreading. Report route-specific p50/p95, HTTP/D1 counts and peak requests per fixed 100 ms bucket; no latency improvement is claimed until CI completes. Tests preserve immediate invalidations and fallback, exact listener counts and rollback. Staging profile only; never deploy automatically.
