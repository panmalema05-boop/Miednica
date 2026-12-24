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

## A9b candidate
A8b base 2fbc74c963cbb3d4912108dfd24f0df4716995f1. Actual SQLite fixture
measurements and flag rollback in tests/radio-a9b.test.mjs. Optional index
schema applied and rolled back only on in-memory isolated database.
A8b frontend profile unchanged; no production traffic or migration.
See docs/REALTIME-A9B.md.

## A10b combined candidate
Exact A9b rollback: 0099b1f45a509292ea6670c8350ff117eb3bf5f2.
Local SQLite shared fixture, four sizes (1/5/10/25), nine real route
calls per user, 33 -> 21 SQL/user, no response changes or persistent
row changes. Rollback and optional index schema restoration verified.
Workflow repeats with disposable D1 metadata, static/Node regression,
A7b/A8b browser fixture checks and candidate dry-run only.
See docs/REALTIME-A10B.md. No live client/production tests or deployment.

## R87 candidate (2026-12-24)
Base: dd5d1c9fb3b4b2538ca15ab4a746daa6b879d078. Regression and performance measurements explicitly deferred at owner request. No deployment or merge. See docs/R87-PUBLIC-SNAPSHOT.md for validation matrix and rollback.
