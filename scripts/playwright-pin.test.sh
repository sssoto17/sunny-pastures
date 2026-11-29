#!/usr/bin/env bash
# Tests for scripts/playwright-pin.sh (#714) through its command line, on fixture repos under
# $TMPDIR: an admin-setup.md whose step 2 installs Playwright at some version, and an
# apps/web/package.json that pins @playwright/test. What's checked: the check passes where the two
# match and fails where they differ, reads only step 2, and fails on what it can't read.
# Run: bash scripts/playwright-pin.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/scripts/playwright-pin.sh"
pass=0
fail=0

work=$(mktemp -d "${TMPDIR:-/tmp}/playwright-pin-test.XXXXXX")
trap 'rm -rf "$work"' EXIT

check() {
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL: $1" >&2
  fi
}

# Writes a fixture repo at $work/<name>: step 2 installs playwright@$2, apps/web pins $3, and step 3
# mentions playwright@$4 (another step's version, which the check must ignore).
fixture() {
  local root=$work/$1
  mkdir -p "$root/docs/spikes/factory-routine" "$root/apps/web"
  cat >"$root/docs/spikes/factory-routine/admin-setup.md" <<DOC
# Admin setup

## 1. The environment

Nothing about playwright here.

## 2. Its setup script

\`\`\`bash
corepack enable
pnpm dlx playwright@$2 install --with-deps chromium
\`\`\`

## 3. Create the routine

- [ ] An unrelated note: playwright@$4.
DOC
  printf '{\n\t"name": "@sunny-pastures/web",\n\t"devDependencies": {\n\t\t"@playwright/test": "%s"\n\t}\n}\n' "$3" \
    >"$root/apps/web/package.json"
}

# Runs the check against fixture $1; combined output to $work/out, exit code to $status.
run_check() {
  bash "$script" "$work/$1" >"$work/out" 2>&1
  status=$?
}

fixture match 1.65.1 1.65.1 1.40.0
run_check match
check "passes where step 2 and the pin match" "$([[ $status -eq 0 ]] && echo ok)"
check "says which version agrees" "$(grep -q '1\.65\.1' "$work/out" && echo ok)"

fixture mismatch 1.65.1 1.66.0 1.66.0
run_check mismatch
check "fails where they differ" "$([[ $status -ne 0 ]] && echo ok)"
check "names both versions and the file to change" \
  "$(grep -q '1\.65\.1' "$work/out" && grep -q '1\.66\.0' "$work/out" && grep -q 'admin-setup.md' "$work/out" && echo ok)"

fixture range 1.65.1 ^1.65.1 1.65.1
run_check range
check "fails on a pin that isn't exact" "$([[ $status -ne 0 ]] && echo ok)"

fixture none '' 1.65.1 1.65.1
sed -i 's/playwright@ install/playwright install/' "$work/none/docs/spikes/factory-routine/admin-setup.md"
run_check none
check "fails when step 2 installs no versioned Playwright" "$([[ $status -ne 0 ]] && echo ok)"

fixture nostep 1.65.1 1.65.1 1.65.1
sed -i 's/^## 2\. Its setup script/## Setup script/' "$work/nostep/docs/spikes/factory-routine/admin-setup.md"
run_check nostep
check "fails when there is no step 2" "$([[ $status -ne 0 ]] && echo ok)"

fixture twice 1.65.1 1.65.1 1.65.1
sed -i 's/^corepack enable$/pnpm dlx playwright@1.60.0 --version/' "$work/twice/docs/spikes/factory-routine/admin-setup.md"
run_check twice
check "fails when step 2 names a second, different version" \
  "$([[ $status -ne 0 ]] && grep -q '1\.60\.0' "$work/out" && echo ok)"

fixture badjson 1.65.1 1.65.1 1.65.1
printf '{ not json' >"$work/badjson/apps/web/package.json"
run_check badjson
check "fails with its own message on a package.json it can't parse" \
  "$([[ $status -ne 0 ]] && grep -q "isn't valid JSON" "$work/out" && echo ok)"

mkdir -p "$work/empty"
run_check empty
check "fails when the files are missing" "$([[ $status -ne 0 ]] && echo ok)"

echo "playwright-pin: $pass passed, $fail failed"
((fail == 0))
