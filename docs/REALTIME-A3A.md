# A3a: reduce playback progress traffic without changing RuneLite

Base: approved A2b release bf77e874630eab512ea7e9f4bd18f02cb45c70b3.
Real A2b measurements are pending; do not activate A3a in production until
the owner verifies A2b and approves a separate release.

## Changes
- Explicit candidate frontend profile enables only adaptive telemetry in addition
  to A2b. Confirmed stable playback samples are sent at most once per 3 seconds
  rather than every second; changes (pause, seek, track change) bypass the
  throttle, subject to the existing one-in-flight request and next 1-second tick.
  Failed requests are not cached. Legacy client stays supported.
- Candidate sets RADIO_TELEMETRY_SCHEMA_READY=true, skipping repeated DDL
  for both GET and POST. Production schema from earlier owner preflight had
  radio_plugin_track_progress(id,video_id,started_at,duration,current_time,
  playing,updated_at); refresh verification before release. No new schema.
- Atomic conditional upsert for schema-ready, non-lease POST validates the
  current track in the same SQL statement; stale track returns the existing 409
  response, otherwise the existing success response. No plugin API change.
- Reporter lease/telemetry WebSocket and other optional flags remain off.
  No plugin, production D1, or main changes. Rollback: restore A2b runtime config
  and build profile; no migration is required for A3a.

## Local measurement
60 virtual seconds, actual browser scheduler, real SQLite route, one simulated
plugin GET per second, constant playback. Counts represent only telemetry
endpoints, not total Worker requests or Cloudflare billing. No real YouTube,
overlay rendering or live latency was measured. GET response keys, progress
sample age <=2s under stable simulated playback, pause/seek, stale track,
invalid request, origin check and rollback are tested.

| Listeners | POST before | POST after | SQL before | SQL after | Progress writes before/after |
|---:|---:|---:|---:|---:|---:|
|1|60|20|300|80|60/20|
|10|600|200|1920|260|600/200|
|25|1500|500|4620|560|1500/500|
|50|3000|1000|9120|1060|3000/1000|
|100|6000|2000|18120|2060|6000/2000|

GET count 60 in each window; unchanged. Native plugin testing still required
to ensure the 3-second sample interval is acceptable to visual animation.
For a first release, compare on one plugin and one/two radios, checking pause,
seek, next track, current-track overlay and listener messages. A later A3b could
use a shared reporter lease after separate additive schema approval.
