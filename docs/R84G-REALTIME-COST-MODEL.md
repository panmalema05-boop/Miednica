# R84g3 — realtime cost model
Verified against src/realtime/achievement-reporter-registry.mjs.
Registration: one pairing SELECT per accepted registration attempt; cooldown 5 seconds per socket, not a global rate limit. Membership is stored in socket attachments. Election is local. No periodic registry heartbeat.
For N current registered peers, one accepted committed notification sends N WebSocket frames (including sender). P accepted notifications may send P*N frames, including duplicates. Each notification invokes the existing DO path; verify actual billing and invocation counts separately. Failed sends can cause up to three additional roster broadcast rounds.
A membership change broadcasts N rosters each containing N opaque IDs: O(N^2) bytes. Approximate roster size 35*N+120 bytes; at N=100 about 362 KB total per broadcast; N=500 about 8.81 MB. Sequential initial joins have cumulative cubic byte growth. These are estimates, not measured network bytes.
| N | ACK frames per notification | approximate roster fanout bytes |
|---:|---:|---:|
|1|1|155|
|5|5|1475|
|10|10|4700|
|25|25|24875|
|50|50|93500|
|100|100|362000|
|500|500|8810000|
Measure reconnect churn, duplicate ACK fanout, DO requests/duration, hibernation and D1 rows on isolated environment before enabling flags. Consider coalescing membership broadcasts and bounded exact-key ACK dedup only after correctness review; never suppress owner Share. Clan declaration is not authoritative membership proof; rollout blocked pending security review. No tests run or deployment.
