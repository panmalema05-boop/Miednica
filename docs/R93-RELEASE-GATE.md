# R93–R95 release gate
Candidate: optimization/r85-site-request-reduction, validated through d38cd643a90dee5b9f5ae2bd69af6d5cd1801d61.
CI: https://github.com/panmalema05-boop/Miednica/actions/runs/51581968193

## Before preview
- Verify effective release bundle includes R87–R91 and required feature flags.
- Use separate Worker, D1 and Durable Object namespace; verify bindings before deployment. Never use production Discord secrets or send live notifications.
- Seed isolated test data. Record candidate and baseline commits.
- Do not merge main or deploy production.

## Playback acceptance
Use radioDiagnostics=1 on the isolated preview. Capture ten minutes of actual playback per scenario: one browser and one existing plugin, two browsers and one plugin, background tab, track transitions, reconnect. Use an isolated compatible plugin endpoint only if already supported; otherwise mark plugin scenario blocked. Record page API and radio counts separately, playing seconds, peak five-second buckets, and Worker request counts where available. Compare like-for-like baseline. Check pairing, queue, DJ/admin, presence and active clan chest. No production mutations.

## Production gate
Review evidence and obtain explicit owner approval. Verify production schema compatibility and backup before any deployment. Preserve previous Worker version and reviewed revert sequence. No automatic production deployment. Current blocker: no verified isolated Cloudflare environment or deployment access.
