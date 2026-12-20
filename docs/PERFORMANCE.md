# Performance audit

Initial source audit, not a measured benchmark. Preserve radio synchronization, listener presence and chat delivery until dedicated tests exist.

- Background effects: two requestAnimationFrame loops; braziers: one. Browsers normally throttle hidden tabs; measure before adding lifecycle changes.
- Radio: refresh 3s, admin 10s, presence 15s, progress paint 250ms, sync 2s, telemetry 1s. These are callback cadences, not necessarily network requests. Do not change blindly.
- Chat: refresh 10s, clock 1s.
- WOM activity: refresh 60s, direct upstream then proxy fallback. Prevent overlapping refreshes while an earlier request is pending.
- GE: one fetch on init; direct upstream currently returns full dataset. Evaluate existing filtered Worker endpoint separately, preserving fallback.
- Baseline required: desktop/mobile network requests and bytes, main-thread time, frame rate, visual screenshots. Existing browser smoke tests use blocked external APIs and are not production benchmarks.

## GE filtered endpoint
Header widgets now prefer /api/ge-prices (four tracked items, existing 60-second cache) and retain direct Wiki fallback for errors or incomplete data. Formatting unchanged. A failed proxy may add up to eight seconds before fallback; production byte savings and latency not yet measured. Browser fixtures cover proxy and fallback.

## Radio progress DOM writes
Compare displayed time and width before writing. Retains 250 ms cadence and original formulas; no playback, polling or telemetry changes. MutationObserver fixture checks identical values do not mutate DOM and changed values still render. CPU savings not yet measured.

## Current track metadata
Avoid identical title writes and non-admin text replacement. Admin action buttons still rebuild as before to preserve handlers; role downgrade removes them. Fixture tests unchanged text identity and role transitions. No polling changes.

## Snow canvas resize
Skip canvas backing-store resets on resize events when viewport dimensions are unchanged. Actual dimension changes still resize normally; particles, frame cadence and drawing unchanged. Browser fixture observes width/height mutations. No measured CPU/GPU improvement claimed.

## World canvas frame allocations
Replace the five boss-position array and map allocation inside renderFrame with equivalent scalar multiplications. Coordinates, order, drawing and frame cadence unchanged. This is a small allocation reduction, not a measured frame-rate improvement.

## Repeatable local measurement
Browser CI now records one-second animation-frame sample, DOM element count, local resource count/transfer bytes, navigation timings and viewport screenshot per desktop/mobile project. Results are uploaded in browser-evidence. External requests are blocked, APIs are not live, reduced-motion is enabled and shared CI hardware varies. This is diagnostic evidence, not a production benchmark or a before/after comparison. No arbitrary FPS threshold.

## First recorded modernized sample (2026-12-15)
CI run 49655216050, commit 6b255158e94cd72cf4f5476b968c8d0a49e9d31b: 58 browser tests passed in 41.9 s. Desktop 1440x900: 20.72 sampled FPS, load 474 ms. Mobile emulation: effective inner viewport 704x1524 (configured 390x844), 57.51 sampled FPS, load 401.7 ms. Both: 89 local resources, 696348 transfer bytes, 4042 DOM elements. Single sample, reduced motion, external requests blocked, shared CI hardware; no production or comparative performance claim. Investigate desktop animation cost and mobile viewport scaling before changing visual behavior.

## Static canvas and startup guard
Below existing boss animation thresholds (world 900px, header 1120px), draw static layers once per rebuild instead of every frame. Identical resize dimensions including header size and DPR skip rebuilding deterministic static scenes. Animated desktop layers retain all drawing, particles and cadence. Core startup is guarded against repeated invocation. Browser fixture checks static world draw count and resize invalidation. Visual equivalence and performance improvement still require verification.

## Repeated comparison
Use five navigations and one-second frame samples per viewport and version; report medians and retain raw samples. Routing disables HTTP cache in Playwright. Sequential shared CI samples still vary and do not establish physical-device performance. Previous single-sample run 49657267303 passed 60 modernized and 2 baseline tests; desktop 18.71 vs 23.31 FPS, mobile 57.93 vs 57.18 FPS; load 416.1 vs 356.5 ms desktop, 345.5 vs 446.2 ms mobile. Keep candidate isolated pending repeated comparison.

## Isolated canvas profile
Sequential fresh-page fixtures measure idle, snow, world, header, braziers and combined effects, 500ms warmup and 2s sampling. Header fixture suppresses world bosses at logical width 899px but retains static world canvas. Callback wall time measures JS and Canvas submission, not GPU completion. Fixture layout differs from production; mobile may not meet boss thresholds. No application graphics changes.

## Brazier stand cache
Run 49659190667: isolated desktop callback costs per frame: snow 0.128ms, world 0.393ms, header 0.268ms, braziers 0.540ms, all 1.256ms; isolated combined 59.25 FPS. Cache each ornate stand in a native-size offscreen canvas, rebuild on theme change. Preserve aura, particle count, sparks, flame tongues, draw order and cadence. Alpha compositing may differ slightly at antialiased edges; visual comparison remains necessary. Test counts six stand gradients per brazier and theme rebuild.

## Full-page controlled comparison
Separate functional tests from both performance runs; run modernized and original with one worker each. Full-page ablation uses fresh pages, three samples per scenario, local assets only, and disables individual canvas initializers in intercepted test responses, not production files. Results measure combined page behavior, not GPU utilization.

## Offscreen header rendering
Skip animated header canvas drawing while IntersectionObserver reports it outside the viewport. Initial/static redraw after resize still runs; animation resumes using the existing absolute timestamp. World rendering and all visible artwork unchanged. Full-page ablation run 49661203122 showed desktop 31.51 FPS all effects versus 60.53 without world/header module. This optimization targets scrolling, not initial visible-header cost.

## Experimental frontend build
Run node scripts/build-frontend.mjs dist/public to produce a separate preview tree. Adjacent local CSS links are concatenated in original order, same directory for relative URLs, and imports/charset groups skipped. Adjacent classic scripts are eligible only without strict directives or document.currentScript/write; deferred/external scripts and intervening markup remain barriers. Source modules stay intact. Not wired to deployment; verify browser tests and visual output before use.

## Bundled preview validation
CI builds a separate dist/public tree, temporarily serves it in place of source assets, runs functional browser tests and isolated five-sample performance tests, then restores source directory. No deployment configuration changes. Source and bundled results remain separate artifacts.

## Constant boss gradient cache
Reuse the three constant header boss radial gradients (Graardor, Kree'Arra, Zilyana) until geometry changes; clear cache on actual resize. Pulsing gradients, polygon geometry, draw order and resolution are unchanged. Expected three fewer gradient allocations per animated header frame after warmup. Browser fixture checks allocation and resize invalidation; visual equivalence and actual performance gain still require measurement.

## Opaque world copy
The static world bitmap begins with a fully opaque sky fill. Skip the redundant full-world clear before copying that bitmap; retain clear fallback when no static bitmap exists. Header clear remains unchanged because header transparency is not established. Browser test checks every alpha byte of the fixture bitmap and counts world clear/copy calls. Actual GPU savings and visual equivalence across viewport sizes remain to be verified.


## Integration validation — 2026-12-16

GitHub Actions run 49901916653: 82 functional tests passed in each of unbundled and bundled modes. Full-page screenshot comparison of default versus fallback header compositor: desktop mean RGB error 0.583/255, 0.8205% pixels above 8; mobile 0.0363/255, 0.1141% above 8. Dimensions matched. This is not a comparison against the original production branch. External requests are blocked in this fixture.

Unbundled versus bundled: desktop load 645.1 vs 447.6 ms, mobile 623.4 vs 421.8 ms, local resources 98 vs 52. FPS 25.33 vs 26.16 desktop and 53.46 vs 50.84 mobile; runner variation limits conclusions. Earlier request-sharing run 49896318584 reduced catalog/proxy/CSV endpoint calls from 111 to 90 under blocked external requests. CSV endpoint count remained 26. Bundling is tested but not deployed. Production and working branch remain unchanged pending integration review.
