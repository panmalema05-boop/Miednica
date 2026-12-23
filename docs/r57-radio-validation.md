# R57 validation checkpoint

Baseline: 42dea753247eb89ab5aff6467c53ef8e11f5e2dc
Candidate: cac0fcb79135fa34acbed5ac8df58ba75058c889
CI: https://github.com/panmalema05-boop/Miednica/actions/runs/51320715794 (success)

## Change inventory
- .github/workflows/r28-isolated-radio.yml: +31 / -0
- public/js/chat.js: +4 / -2
- public/js/radio-presence.js: +1 / -1
- public/js/radio-telemetry.js: +22 / -14
- public/js/radio.js: +90 / -37
- public/js/realtime-polling.js: +2 / -2
- scripts/staging-profile.mjs: +3 / -1
- src/routes/radio-telemetry.mjs: +5 / -4
- tests/r27-active-radio.test.mjs: +452 / -0
- tests/radio-reporter-lease.test.mjs: +80 / -13

## Verified isolated results
- Shared-cache simulation: 4 sends/min at 1, 5, 10, 25, 50, 100 tabs.
- Two-client HTTP-only failover scenario: 29 seconds after last owner sample.
- Prior SQL fixture: 4 successful writes/min; independent clients without WS still generate up to 301 requests/min at 100 listeners.

## R58 acceptance
Use a staging deployment only, with radioDiagnostics=1. Record 10 minutes of active playback, track transitions, background tab and reconnect; separate radio fetch attempts, page resources and plugin network attempts. Do not sum overlapping browser counters. Record 60-second windows and five-second peaks. No production deployment or schema changes authorized.

## Rollback
Keep baseline and candidate SHAs. Restore prior frontend profile and backend release together if staging regression occurs. Verify pairing, coffer, radio, chat and plugin API. Production rollback requires explicit authorization.

## R58 browser evidence
- Bundled staging Chromium desktop/mobile: 4/4 passed, https://github.com/panmalema05-boop/Miednica/actions/runs/51323747241
- Stable simulated minute: 4 HTTP requests; pause, resume and track restart scenario: 7 requests.
- Browser tests intercept telemetry; no actual YouTube playback or production traffic measured.

- Full-page simulated playback with WS unavailable: 25 HTTP/min (radio 12, chat 6, presence 2, telemetry 4, admin 1), desktop and mobile identical. CI 51325802931. Other API responses are isolated fixtures; no RuneLite traffic included.

- R58k healthy WS run 51326886134: 12 requests/min, including six chat reads. Audit found the fixture returned HTTP 503 for chat; scheduler deliberately retries failures every 10 seconds. This is not evidence of healthy-chat production polling. R58m supplies valid empty chat snapshots for both scenarios.

- R58 final CI 51328353045: 10/10 Chromium tests pass. Healthy WS: 6 HTTP/min (telemetry 4, radio 1, admin 1); fallback: 25/min (radio 12, chat 6, presence 2, telemetry 4, admin 1). Five-second peaks 2 and 3 respectively. Desktop/mobile identical. Mock player/API/WS; excludes plugin, production and actual YouTube. Do not extrapolate whole-page results to many independent users without further testing.

- R59c CI 51331470884 passed: independent telemetry clients 1/5/10/25/50/100, minute 2 disconnected, minute 3 restored. Requests in minute 2: 4/16/31/76/151/301; minutes 3–5: 4 each at every size. All groups 20 successful SQL writes over five minutes. This is telemetry only, not whole-site or RuneLite load.

- R59e CI 51332580958: at 100 clients, 416 HTTP, 416 SQL run attempts, 396 SQL reads, 20 changed rows. Preserve atomic current-track validation and stale 409; do not introduce a worker-local authoritative lease cache. SQL statement counts are not Cloudflare billed row counts.

- R60f CI 51336641382 passed. Optional read-first total SQL statements baseline/candidate: 1=20/40, 5=52/64, 10=92/94, 25=212/184, 50=412/334, 100=812/634. HTTP unchanged; 20 successful writes at every size. Keep RADIO_TELEMETRY_STANDBY_READ_FIRST unset/off in release because small-population overhead conflicts with the active-playback goal. No production config changes.

- R61c CI 51338085296 passed: scheduler-only failed refresh attempts at 0/5/15/35 seconds, explicit invalidation at 60 seconds resets to normal fallback after success. Actual radio refresh also has a 3/6/12/24-second cooldown; scheduler invocation counts are not necessarily HTTP counts. Push invalidation uses background refresh and can encounter that cooldown; manual refresh bypasses it. Do not claim integrated recovery latency until measured.
