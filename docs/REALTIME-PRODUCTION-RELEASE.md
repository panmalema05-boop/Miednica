# Production release runbook — realtime phase 3A
Candidate only. No Cloudflare deployment, migration, production credentials or main branch changes occur in CI.

## Before generating configs
1. Compare the live Cloudflare Worker `konkurs-choinkowy` with the repository `wrangler.jsonc`. Record active Worker version/deployment ID, account, domain/routes, assets, D1 binding (name and ID), all bindings/variables and required secret names (never secret values).
2. Inspect the live DO namespaces/classes and migration history. This generator supports only a Worker with no existing DO history or other deployed rate limit binding. If there is any existing or uncertain lifecycle history, stop and reconcile manually. Verify that the new rate-limit namespace integer is unused across this account, and the migration tag is unique. Do not copy test IDs (1001/1003/1004).
3. Confirm deploy authorization and plan limits. Check current repository main and live version are the expected phase-2 release; do not activate against a different version without retesting. No D1 migrations for 3A.
4. Work in a checkout of this release branch. Generate configs only after completing the live inventory:
   `node scripts/realtime-release-config.mjs --verified-production NAMESPACE_ID MIGRATION_TAG`
   The command requires actual verified values and creates two local files (exclusive writes). It does not communicate with Cloudflare. Do not commit generated files; remove them when finished. Do not share token or secret values.

## Phase A0: provision, but leave realtime off
- Use the **http** generated configuration. Both files keep the same production Worker name, assets and D1 binding, secrets declaration, DO class, migration tag, limiter and existing repository variables. All optional realtime/ready flags explicitly false; previous frontend adaptive flags preserved.
- Check dry-run build, then from an authorized environment explicitly deploy:
  `npx wrangler deploy --dry-run --config wrangler.realtime-http.generated.jsonc`
  `npx wrangler deploy --config wrangler.realtime-http.generated.jsonc`
- This is a real production lifecycle change even though HTTP behavior is retained. Check the HTTP radio, chat, counters, pairing/auth, legacy RuneLite compatibility and site assets. Record the **new** healthy HTTP-only Worker version ID (post-provisioning) from Deployments. Do not continue if anything fails.
- Cloudflare does not permit rollback across a DO lifecycle change. Do not rely on the pre-provisioning Worker version. This newly deployed version is the rollback point. Preserve both generated configs and the tested commit.

## Phase A1: radio/chat invalidation transport only
- The second generated config has identical lifecycle and bindings, only the top-level realtime flag and build profile differ. The frontend script loader includes public radio/chat invalidations, browser leader and HTTP fallback. Presence remains HTTP; exact-counter triggers, global telemetry, public coalescing etc. stay OFF. The complete performance matrix from phase 3 uses additional flags, so no promise that A1 alone achieves those savings.
- Dry-run the enabled config and verify normal assets:
  `npx wrangler deploy --dry-run --config wrangler.realtime-radio-chat.generated.jsonc`
- Only after A0 is validated and its rollback ID recorded, deploy the enabled config. May use Cloudflare gradual deployment after confirming version/asset compatibility and platform support; do not mix lifecycle changes with the rollout.
- Monitor request rate by endpoint, open/reconnect sockets, errors/429/5xx, count parity, chat, queue, skip, paired identity, and RuneLite. Test blocked WS and offline/reconnect. If faults appear, stop; use rollback before further optimization.

## Rollback after A1
- Use Dashboard Deployments rollback to the recorded **post-provisioning A0** version. Alternatively redeploy the tested same release commit with the HTTP config above. Both keep the identical DO class and migration tag: no deleting the namespace or modifying D1. Clients with older HTML will fall back to HTTP if WS unavailable; reload to return immediately to the prior profile. Cloudflare propagation is not instantaneous.
- Do not use D1 drops or remove migration history. If A0 fails before a stable version has been captured, investigate and redeploy HTTP-compatible code while preserving that lifecycle; do not assume Dashboard rollback across it is legal.
- A2 is separate: verify D1/readiness schemas before turning on public DB coalescing and presence WS; do not auto-migrate or activate.

Official references:
- https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
- https://developers.cloudflare.com/workers/versions-and-deployments/
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/
