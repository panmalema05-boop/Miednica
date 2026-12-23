# R75 diagnostics release gates

Baseline: R68 active Worker e5789df2-6b0b-4e3a-a64d-a13ce017fe21. Reverify before any release.

Verified isolated CI: backend 51374272092, desktop/mobile browser 51374272227 (mock socket), aggregation up to 45,000 events in 15 minutes. No live Cloudflare measurement yet.

Candidate config enables diagnostics explicitly; no D1 migration. Do not deploy until authorization, current Worker version and recovery point are verified. Rollback to verified prior Worker version.

Measurement scope: API requests reaching Worker, including WS upgrades separately; no static assets, edge-blocked requests or WS messages. D1 metrics cover direct Worker binding only; missing metadata and internal DO operations are not measured. Source classification is heuristic. Negative cache can omit initial five seconds; wait five seconds before comparison. Buffered persistence can lose recent events on unexpected termination. Admin control requests excluded.

Measure 15 minutes each: diagnostic disabled baseline, enabled idle, active capture, one browser+one plugin playing, two independently paired browsers+plugins. Compare external HTTP, internal DO requests, storage writes, D1 rows and errors. Verify admin session expiry, unauthorized access, tab close, stop, expiry and rollback. Do not claim overhead reduction from simulated aggregation alone.
