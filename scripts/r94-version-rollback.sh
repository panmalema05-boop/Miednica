#!/usr/bin/env bash
set -euo pipefail
# Explicit invocation only, after approved deployment and failed smoke.
previous="${1:?previous version required}"
version="${2:?candidate version required}"
[[ "$previous" =~ ^[a-f0-9-]{36}$ && "$version" =~ ^[a-f0-9-]{36}$ && "$previous" != "$version" ]]
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
wrangler=./node_modules/.bin/wrangler
active_version() {
  "$wrangler" deployments list --name konkurs-choinkowy > "$temp/deployments" 2>"$temp/errors" || return 1
  node --input-type=module - "$temp/deployments" <<'JS'
import fs from 'node:fs'; import assert from 'node:assert/strict';
const rows=fs.readFileSync(process.argv[2],'utf8').split(/\r?\n/).filter(s=>/^Version\(s\):/.test(s));
assert.ok(rows.length);
const m=rows.at(-1).match(/\(100%\)\s+([a-f0-9-]{36})/i);
assert.ok(m,'No singular active version');
console.log(m[1]);
JS
}

test "$(active_version)" = "$version" || { echo 'Production changed; rollback prohibited'; exit 1; }
"$wrangler" rollback "$previous" --name konkurs-choinkowy --message "R94 smoke failure" --yes
test "$(active_version)" = "$previous"
node scripts/r7-production-smoke.mjs 7
echo R94_ROLLBACK_VERIFIED
