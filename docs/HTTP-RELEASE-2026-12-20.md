# HTTP-only production release, 20 December 2026

Selected from optimization/request-reduction (25ce2fe86a387d870db864a83776bcd0eae804a8), based on main 2a2f49eab7eb449a8e395aa406f6f362d03a3af7. The main rank layout fix is retained.
- Boss week, announcements and Discord events: 5 min; Discord calendar: 10 min; WOM activity and name changes: 15 min.
- Same-document admin status deduplication; adaptive admin polling (10 s for privileged users, 60 s otherwise; immediate refresh on visibility).
- Adaptive radio playback telemetry: stable reports at most once per 3 s, immediate changes and retry on failures. No global reporter, shared heartbeat, idle suppression or WS enabled.
- All existing Worker routes, production Wrangler configuration and D1 schema unchanged. Radio/chat polling and active HTTP heartbeat retained. No RuneLite changes.
- Rollback: revert this release commit (or restore previous Worker/frontend deployment); backup branch backup/20.12-przed-wdrozeniem-optymalizacji. No database rollback required.
- Local/browser tests do not establish hosted deployment or actual RuneLite playback. Cloudflare activation and hosted metrics require separately verified access.
