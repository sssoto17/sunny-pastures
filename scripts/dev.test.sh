#!/usr/bin/env bash
# Tests for scripts/dev.sh (`pnpm dev`, #880) through its command line, in a throwaway folder under
# $TMPDIR. `pnpm` is a fake on PATH: it records its arguments and the variables it was given, and
# exits 3 when $work/fail-dev exists. What's checked: the web app's dev script gets every variable
# of a fixture .env with dummy values, plus the stack's URL and publishable key under the
# NEXT_PUBLIC_* names the browser reads, and no value appears in the script's output or in any
# command's arguments. `supabase` and `psql` are fakes too, for the stack check (#895): a stopped
# stack or a DATABASE_URL that can't sign in names the step to run and starts nothing.
# Run: bash scripts/dev.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/scripts/dev.sh"
pass=0
fail=0

work=$(mktemp -d "${TMPDIR:-/tmp}/dev-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/repo"

cat >"$work/bin/pnpm" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
printf '%s\n' "$*" >"$dir/pnpm-args"
for name in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY DATABASE_URL SUPABASE_URL SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_ART_BASE_URL; do
  printf '%s=%s\n' "$name" "${!name-<unset>}"
done >"$dir/pnpm-env"
if [[ -f $dir/fail-dev ]]; then
  exit 3
fi
FAKE
# The stack check (`supabase/db.sh check`, #895): supabase status fails when $work/stack-stopped
# exists; psql fails, as a wrong password does, when $work/fail-psql exists.
cat >"$work/bin/supabase" <<'FAKE'
#!/usr/bin/env bash
[[ -f $(dirname "$0")/../stack-stopped ]] && exit 1
exit 0
FAKE
cat >"$work/bin/psql" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
cat >/dev/null
if [[ -f $dir/fail-psql ]]; then
  echo 'psql: error: FATAL:  password authentication failed for user "game_api"' >&2
  exit 2
fi
FAKE
chmod +x "$work/bin/pnpm" "$work/bin/supabase" "$work/bin/psql"
export PATH="$work/bin:$PATH"

check() {
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL: $1" >&2
  fi
}

# Dummy values. Each publishable key is built at runtime from a short word, so no literal in this
# file looks like a secret to gitleaks (as in scripts/build-for-stack.test.sh).
dummy_publishable() { printf 'sb_publishable_%s%s%s' "$1" "$1" "$1"; }
url=http://dummy-stack-host.invalid:61234
pub=$(dummy_publishable farmdummy)
next_url=http://dummy-next-host.invalid:61235
next_pub=$(dummy_publishable bakedummy)
db=postgresql://game_api:dummypw0123@127.0.0.1:55322/postgres

run_dev() {
  rm -f "$work/pnpm-args" "$work/pnpm-env"
  (cd "$work/repo" && bash "$script") >"$work/out" 2>&1
  status=$?
}

# The variable $1 reached the dev script with the value $2.
got() { grep -qxF "$1=$2" "$work/pnpm-env"; }

# None of the values given appears in the output or in pnpm's arguments, whole or in part.
hidden() {
  local args=() v
  for v in "$@"; do args+=(-e "$v" -e "${v: -8}"); done
  ! grep -qF "${args[@]}" "$work/out" && ! grep -qsF "${args[@]}" "$work/pnpm-args"
}

# --- .env as `pnpm db:env` writes it ------------------------------------------------------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$db" "$url" "$pub" >"$work/repo/.env"
run_dev
check "exits 0 when the dev server stops cleanly" "$([[ $status -eq 0 ]] && echo ok)"
check "runs @sunny-pastures/web's dev script" "$(grep -qx -- '--filter @sunny-pastures/web dev' "$work/pnpm-args" && echo ok)"
check "hands the server every variable in .env" \
  "$(got DATABASE_URL "$db" && got SUPABASE_URL "$url" && got SUPABASE_PUBLISHABLE_KEY "$pub" && echo ok)"
check "hands the browser SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as NEXT_PUBLIC_*" \
  "$(got NEXT_PUBLIC_SUPABASE_URL "$url" && got NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY "$pub" && echo ok)"
check "shows no value" "$(hidden "$db" "$url" "$pub" && echo ok)"
check "names where each NEXT_PUBLIC_* value came from" \
  "$(grep -q 'NEXT_PUBLIC_SUPABASE_URL from SUPABASE_URL' "$work/out" && grep -q 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from SUPABASE_PUBLISHABLE_KEY' "$work/out" && echo ok)"

# --- the NEXT_PUBLIC_* names in .env win; quotes stripped; an empty value stays empty ------------
printf 'DATABASE_URL=%s\nSUPABASE_URL="%s"\nSUPABASE_PUBLISHABLE_KEY=%s\nNEXT_PUBLIC_SUPABASE_URL="%s"\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\nNEXT_PUBLIC_ART_BASE_URL=\n' \
  "$db" "$url" "$pub" "$next_url" "$next_pub" >"$work/repo/.env"
run_dev
check "prefers NEXT_PUBLIC_* in .env, quotes stripped" \
  "$(got NEXT_PUBLIC_SUPABASE_URL "$next_url" && got NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY "$next_pub" && got SUPABASE_URL "$url" && echo ok)"
check "passes an empty optional variable as unset" "$(got NEXT_PUBLIC_ART_BASE_URL '<unset>' && echo ok)"
check "shows none of the four values" "$(hidden "$url" "$pub" "$next_url" "$next_pub" && echo ok)"

# --- placeholders from .env.example and CRLF line ends -------------------------------------------
printf 'DATABASE_URL=%s\r\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>\r\nSUPABASE_URL=%s\r\nSUPABASE_PUBLISHABLE_KEY=%s\r\n' \
  "$db" "$url" "$pub" >"$work/repo/.env"
run_dev
check "falls back past a <placeholder> to SUPABASE_PUBLISHABLE_KEY, without carriage returns" \
  "$([[ $status -eq 0 ]] && got NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY "$pub" && got SUPABASE_URL "$url" && echo ok)"

# --- the dev server fails -----------------------------------------------------------------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$db" "$url" "$pub" >"$work/repo/.env"
touch "$work/fail-dev"
run_dev
rm -f "$work/fail-dev"
check "exits with the dev server's failure" "$([[ $status -eq 3 ]] && echo ok)"

# --- an incomplete .env -------------------------------------------------------------------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\n' "$db" "$url" >"$work/repo/.env"
run_dev
check "fails without a publishable key, and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && echo ok)"
check "names the missing key and db:env, without a value" \
  "$(grep -q 'SUPABASE_PUBLISHABLE_KEY' "$work/out" && grep -q 'pnpm db:env' "$work/out" && hidden "$db" "$url" && echo ok)"

rm -f "$work/repo/.env"
run_dev
check "fails without a .env, and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:env' "$work/out" && echo ok)"

# --- the stack check (#895): name the missing step instead of a farm that won't load -------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$db" "$url" "$pub" >"$work/repo/.env"
touch "$work/stack-stopped"
run_dev
rm -f "$work/stack-stopped"
check "with the stack stopped, names pnpm db:start and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:start' "$work/out" && hidden "$db" "$url" "$pub" && echo ok)"

touch "$work/fail-psql"
run_dev
rm -f "$work/fail-psql"
check "when .env's DATABASE_URL can't sign in (a reset, another folder's password), names pnpm db:env and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:env' "$work/out" && echo ok)"
check "shows neither psql's error nor any value" \
  "$(! grep -q 'FATAL' "$work/out" && hidden "$db" "$url" "$pub" && echo ok)"

printf 'SUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$url" "$pub" >"$work/repo/.env"
run_dev
check "with no game_api DATABASE_URL in .env, names pnpm db:env and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:env' "$work/out" && echo ok)"

echo "dev: $pass passed, $fail failed"
((fail == 0))
