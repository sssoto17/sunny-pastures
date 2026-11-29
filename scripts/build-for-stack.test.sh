#!/usr/bin/env bash
# Tests for scripts/build-for-stack.sh (`pnpm build:stack`, #714) through its command line, in a
# throwaway folder under $TMPDIR. `pnpm` is a fake on PATH: it records its arguments and the two
# NEXT_PUBLIC_* values it was given, prints both values as a build that logged them would, and
# fails when $work/fail-build exists. What's checked: the build gets the stack's URL and
# publishable key from a fixture .env with dummy values, and neither value appears in the script's
# output or in any command's arguments, whether the build passes or fails or .env is incomplete.
# Run: bash scripts/build-for-stack.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/scripts/build-for-stack.sh"
pass=0
fail=0

work=$(mktemp -d "${TMPDIR:-/tmp}/build-for-stack-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/repo"

cat >"$work/bin/pnpm" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
printf '%s\n' "$*" >"$dir/pnpm-args"
printf '%s\n%s\n' "${NEXT_PUBLIC_SUPABASE_URL:-}" "${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}" >"$dir/pnpm-env"
echo "build: url ${NEXT_PUBLIC_SUPABASE_URL:-} key ${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}"
echo "build warning: ${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}" >&2
if [[ -f $dir/fail-build ]]; then
  exit 4
fi
FAKE
chmod +x "$work/bin/pnpm"
export PATH="$work/bin:$PATH"

check() {
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL: $1" >&2
  fi
}

# Dummy values, distinct enough that a partial leak would show (hidden() checks slices of each).
# Each publishable key is built at runtime from a short, low-entropy word, so no literal in this
# file looks like a secret to gitleaks (`guard / secrets`, PR #733), yet keeps the real prefix.
dummy_publishable() { printf 'sb_publishable_%s%s%s' "$1" "$1" "$1"; }
url=http://dummy-stack-host.invalid:61234
pub=$(dummy_publishable farmdummy)
next_url=http://dummy-next-host.invalid:61235
next_pub=$(dummy_publishable bakedummy)

# Runs the script in the throwaway repo; combined output to $work/out, exit code to $status.
run_build() {
  rm -f "$work/pnpm-args" "$work/pnpm-env"
  (cd "$work/repo" && bash "$script") >"$work/out" 2>&1
  status=$?
}

# Neither the URL ($1) nor the key ($2) given appears in the output or in pnpm's arguments, whole
# or in part: a slice of each that neither the fake build's output nor the script's own messages
# hold counts as a leak too (the key's slices cover its prefix, its own part and its tail).
hidden() {
  local slices=("$1" "${1:7:12}" "${1: -8}" "$2" "${2:4:10}" "${2:15:8}" "${2: -8}") args=() s
  for s in "${slices[@]}"; do args+=(-e "$s"); done
  ! grep -qF "${args[@]}" "$work/out" && ! grep -qsF "${args[@]}" "$work/pnpm-args"
}

# --- .env as `pnpm db:env` writes it ------------------------------------------------------------
printf 'DATABASE_URL=postgresql://game_api:pw@127.0.0.1:55322/postgres\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' \
  "$url" "$pub" >"$work/repo/.env"
run_build
check "exits 0 when the build passes" "$([[ $status -eq 0 ]] && echo ok)"
check "builds @sunny-pastures/web" "$(grep -qx -- '--filter @sunny-pastures/web build' "$work/pnpm-args" && echo ok)"
check "hands the build SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as NEXT_PUBLIC_*" \
  "$([[ $(cat "$work/pnpm-env") == "$url"$'\n'"$pub" ]] && echo ok)"
check "shows neither value, though the build printed both" "$(hidden "$url" "$pub" && echo ok)"
check "shows the build's output, with each value hidden" \
  "$(grep -qx 'build: url <hidden> key <hidden>' "$work/out" && grep -qx 'build warning: <hidden>' "$work/out" && echo ok)"
check "names the variables it read" \
  "$(grep -q 'SUPABASE_URL' "$work/out" && grep -q 'SUPABASE_PUBLISHABLE_KEY' "$work/out" && echo ok)"

# --- the NEXT_PUBLIC_* names in .env win over the SUPABASE_* ones -------------------------------
printf 'SUPABASE_URL="%s"\nSUPABASE_PUBLISHABLE_KEY=%s\nNEXT_PUBLIC_SUPABASE_URL="%s"\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\n' \
  "$url" "$pub" "$next_url" "$next_pub" >"$work/repo/.env"
run_build
check "prefers NEXT_PUBLIC_* in .env, quotes stripped" \
  "$([[ $status -eq 0 && $(cat "$work/pnpm-env") == "$next_url"$'\n'"$next_pub" ]] && echo ok)"
check "shows none of the four values" "$(hidden "$next_url" "$next_pub" && hidden "$url" "$pub" && echo ok)"

# --- a placeholder from .env.example counts as unset ---------------------------------------------
printf 'NEXT_PUBLIC_SUPABASE_URL=%s\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' \
  "$url" "$url" "$pub" >"$work/repo/.env"
run_build
check "falls back past a <placeholder> to SUPABASE_PUBLISHABLE_KEY" \
  "$([[ $status -eq 0 && $(cat "$work/pnpm-env") == "$url"$'\n'"$pub" ]] && echo ok)"

# --- a .env saved with CRLF line ends --------------------------------------------------------
printf 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>\r\nSUPABASE_URL=%s\r\nSUPABASE_PUBLISHABLE_KEY=%s\r\n' \
  "$url" "$pub" >"$work/repo/.env"
run_build
check "reads a CRLF .env without the carriage returns, placeholder still skipped" \
  "$([[ $status -eq 0 && $(cat "$work/pnpm-env") == "$url"$'\n'"$pub" ]] && echo ok)"

# --- a failing build ----------------------------------------------------------------------------
printf 'SUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$url" "$pub" >"$work/repo/.env"
touch "$work/fail-build"
run_build
rm -f "$work/fail-build"
check "exits with the build's failure" "$([[ $status -eq 4 ]] && echo ok)"
check "shows neither value when the build fails" "$(hidden "$url" "$pub" && echo ok)"

# --- an incomplete .env -------------------------------------------------------------------------
printf 'SUPABASE_URL=%s\n' "$url" >"$work/repo/.env"
run_build
check "fails without a publishable key, and builds nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && echo ok)"
check "names the missing key and db:env, without the URL's value" \
  "$(grep -q 'SUPABASE_PUBLISHABLE_KEY' "$work/out" && grep -q 'pnpm db:env' "$work/out" && hidden "$url" "$pub" && echo ok)"

rm -f "$work/repo/.env"
run_build
check "fails without a .env, and builds nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:env' "$work/out" && echo ok)"

echo "build-for-stack: $pass passed, $fail failed"
((fail == 0))
