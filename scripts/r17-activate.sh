#!/usr/bin/env bash
set -euo pipefail
previous="${1:?verified previous version required}"
[[ "$previous" =~ ^[a-f0-9-]{36}$ ]]
test "${R17_RELEASE_APPROVED:-}" = 'yes'
test -n "${CLOUDFLARE_API_TOKEN:?}"
test -n "${CLOUDFLARE_ACCOUNT_ID:?}"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
wrangler=./node_modules/.bin/wrangler
active_version() {
 "$wrangler" deployments list --name konkurs-choinkowy > "$temp/deployments"
 node --input-type=module - "$temp/deployments" <<'JS'
import fs from 'node:fs'; import assert from 'node:assert/strict';
const rows=fs.readFileSync(process.argv[2],'utf8').split(/\r?\n/).filter(s=>/^Version\(s\):/.test(s));
const m=rows.at(-1)?.match(/\(100%\)\s+([a-f0-9-]{36})/i);
assert.ok(m,'No singular active version');console.log(m[1]);
JS
}
node --input-type=module -e "import fs from 'node:fs';import assert from 'node:assert/strict';assert.equal(JSON.parse(fs.readFileSync('wrangler.r17.candidate.jsonc')).vars.PLUGIN_PRIVATE_SESSION_ENABLED,'true')"
test "$(active_version)" = "$previous"
node scripts/r7-production-smoke.mjs 7
"$wrangler" deploy --dry-run --config wrangler.r17.candidate.jsonc --outdir "$temp/dry"
test "$(active_version)" = "$previous"
if ! "$wrangler" deploy --config wrangler.r17.candidate.jsonc > "$temp/deploy.log" 2>&1; then
 echo 'Deployment outcome uncertain; inspect active version before retry'; exit 1
fi
version="$(node --input-type=module - "$temp/deploy.log" <<'JS'
import fs from 'node:fs';import assert from 'node:assert/strict';
const m=fs.readFileSync(process.argv[2],'utf8').match(/Current Version ID:\s*([a-f0-9-]{36})/i);
assert.ok(m);console.log(m[1]);
JS
)"
test "$(active_version)" = "$version"
if ! node scripts/r17-production-smoke.mjs; then
 bash scripts/r12-version-rollback.sh "$previous" "$version"
 exit 1
fi
echo "R17_PRODUCTION_ACTIVE=$version"
