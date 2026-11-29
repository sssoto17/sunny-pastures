#!/usr/bin/env bash
# Checks that the factory's setup script installs the Playwright that apps/web pins (#714): every
# `playwright@<version>` in step 2 of docs/spikes/factory-routine/admin-setup.md must equal
# apps/web's exact `@playwright/test` pin. Each Playwright release wants its own browser builds, so
# a setup script left behind a pin bump installs a Chromium the tests can't launch (spike #705,
# check 5). `ci / scripts` runs it on every PR.
# Usage: scripts/playwright-pin.sh [repo root, default .]
# Tests: scripts/playwright-pin.test.sh
set -euo pipefail

root=${1:-.}
doc=docs/spikes/factory-routine/admin-setup.md
pkg=apps/web/package.json

fail() {
  if [[ ${GITHUB_ACTIONS:-} == true ]]; then
    echo "::error title=playwright-pin::$1"
  fi
  echo "playwright-pin: $1" >&2
  exit 1
}

[[ -f $root/$doc ]] || fail "$doc not found under $root."
[[ -f $root/$pkg ]] || fail "$pkg not found under $root."

pin=$(jq -r '.devDependencies["@playwright/test"] // .dependencies["@playwright/test"] // empty' "$root/$pkg") ||
  fail "$pkg isn't valid JSON."
[[ $pin =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] ||
  fail "$pkg pins @playwright/test at '${pin:-nothing}', not an exact version."

# Step 2 runs from its heading to the next level-2 heading.
grep -q '^## 2\. ' "$root/$doc" || fail "$doc has no step 2 (a '## 2. ' heading)."
versions=$(awk '/^## 2\. /{on=1; next} /^## /{on=0} on' "$root/$doc" |
  grep -oE 'playwright@[0-9A-Za-z.+-]+' | sed 's/^playwright@//' | sort -u || true)
[[ -n $versions ]] || fail "step 2 of $doc installs no playwright@<version>."

if [[ $versions != "$pin" ]]; then
  fail "step 2 of $doc installs playwright@$(printf '%s' "$versions" | paste -sd, -), but $pkg pins @playwright/test $pin. Change step 2 to $pin, and tell the admin to paste the setup script into the sunny-factory environment again."
fi
echo "playwright-pin: step 2 of $doc and $pkg agree on Playwright $pin."
