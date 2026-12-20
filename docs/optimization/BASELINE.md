# Request reduction baseline — 2026-12-19

Baseline: main commit b8c43c0f59e0a061e0a26f79a202b79fd836fd3e; backup/19.12-przed-optymalizacja-zapytan.
Working branch: optimization/request-reduction.

## Static inventory (not measured traffic)
| Source | Interval | Nominal requests/min |
|---|---:|---:|
| public/js/radio.js:310 refresh | 3000 ms | 20 |
| radio.js:310 refreshAdmin | 10000 ms | 6 |
| radio.js:310 reportListenerPresence | 15000 ms | 4 |
| public/js/chat.js:521 | 10000 ms | 6 |
| public/js/boss-week.js:168 active round | 15000 ms | 4 |
| public/js/discord-calendar.js:109 visible | 60000 ms | 1 |
| public/js/wom-activity.js:93 | 60000 ms | 1 |
| public/js/wom-name-changes.js:54 | 60000 ms | 1 |

Partial nominal sum: 43/min per active page with all listed timers running. Excludes startup, user actions, retries, other modules and plugin traffic. In-flight guards, visibility and chat lifecycle may reduce actual counts. Radio telemetry timer (1000 ms) is not equivalent to network traffic and is excluded pending inspection. Do not treat this estimate as measured Cloudflare usage.

## Measurement protocol
Compare identical baseline and candidate builds with the same fixtures, browser, viewport, session duration, radio state, chat state and boss phase. Record warmup separately; capture steady-state network requests by endpoint/method/status, latency p50/p95, transferred bytes, CPU and memory. Test visible/hidden pages, multiple tabs, reconnect and fallback. Run load scenarios 1/10/25/50/100/200 users against isolated test infrastructure, not production. Record Worker invocations/CPU, D1 rows read/written, Durable Object requests/messages/duration separately using available Cloudflare metrics. Mark unavailable metrics explicitly. Compare rates over identical windows; improvement = (baseline-candidate)/baseline * 100 for nonzero baseline. Keep raw results and test run links with commit hashes.

## Compatibility gates
Do not change plugin source, build, HTTP URLs, methods, auth, payloads, response schemas/statuses or semantics. Verify existing worker integration and route tests, then exercise the actual current plugin build where available. New realtime notifications must not block or change successful existing writes; publish only after persistence, avoid private data in public messages, recover missed notifications with authoritative snapshots. D1 remains authoritative. HTTP fallback must be bounded and back off on failure. No production deployment or database migration without approval.

## Status
Static partial inventory recorded. Runtime baseline, Cloudflare metrics, plugin build verification and post-change measurements: NOT RUN. No performance improvement claimed.
