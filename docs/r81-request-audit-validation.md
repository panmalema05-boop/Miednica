# R81 request audit release gates

Verified commit 1d8cf5571a45c1227e249293033f775d2513abc4: backend run 51416675718 and browser run 51416675743 succeeded.

Five-minute independent client simulation (1, 5, 10, 25, 50, 100 clients): each scale produced 20 attempts and accepted writes at legacy cadence, 17 at opt-in R80 cadence. At all multi-client scales ownership transferred from client 0 to client 1 after departure at 150 seconds. Immediate simulated lease push and mocked server; not live Cloudflare or total page traffic.

R80 remains disabled by default. Keep 22-second server lease and legacy plugin API. Do not enable until mixed-client and delayed/missing push scenarios are verified. No D1 schema changes planned.

Before release: verify current R75 Worker version, exact candidate configuration delta, protected environment, fresh D1 recovery point, latest CI and user approval. Preserve main and RuneLite plugin. Rollback to verified previous Worker version.

After authorized release compare 15-minute captures: plugin only, visible page radio off, active playback, two independently paired browsers and plugins. Compare HTTP counts separately from upgrades, source and endpoint breakdown, peak buckets, failures and functionality. Do not equate simulated telemetry savings with total HTTPS reduction. Diagnostic D1 proxy remains disabled.
