# R12 release gate

Do not deploy until explicit production approval.
- Pin candidate SHA and successful CI for that exact SHA.
- Obtain fresh read-only D1 recovery bookmark and verify schema.
- Verify current active Worker version; record it as rollback target.
- Dry-run wrangler.r12.candidate.jsonc. Keep PLUGIN_PARTY_LEASE_ENABLED=false.
- Validate legacy R7 smoke plus boss KC, coffer, party peek and legacy socket negotiation on isolated staging.
- Deploy only through protected mennica-worker-release environment.
- Confirm new version ID and run smoke checks. On failure roll back only if active version still equals the version deployed by this run.
- Verify restored version and smoke. Never restore D1 automatically.
- Enable party lease in a separate approved deployment after real client compatibility and fallback checks.
- Measure HTTPS, D1 and DO before and after for 1,5,10,25 clients.
- Stop on ambiguous deployment result or external version change; inspect manually.
