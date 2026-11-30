#!/usr/bin/env bash
# Tests for scripts/pr-check.sh (`pnpm pr:check`, #768) through its command line, in a throwaway
# git repo under $TMPDIR. `pnpm` is a fake on PATH: it records each script it was asked to run and
# fails the one named in $work/fail-check. What's checked: every check runs and passes, one failing
# check makes the run fail and is named, the run starts from a subfolder, and a missing
# `node_modules` or `pnpm` fails closed with a message saying how to fix it.
# Run: bash scripts/pr-check.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/scripts/pr-check.sh"
pass=0
fail=0

work=$(mktemp -d "${TMPDIR:-/tmp}/pr-check-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/repo/node_modules" "$work/repo/apps/web"
git -C "$work/repo" init -q

cat >"$work/bin/pnpm" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
[[ $1 == -s ]] && shift
printf '%s\n' "$*" >>"$dir/pnpm-calls"
if [[ -f $dir/fail-check && $1 == "$(cat "$dir/fail-check")" ]]; then
  echo "fake $1: something is wrong"
  exit 3
fi
FAKE
chmod +x "$work/bin/pnpm"

# A PATH with no pnpm on it: only the tools the script needs before it looks for pnpm.
mkdir -p "$work/nopnpm"
for tool in bash git dirname mktemp date cat rm; do
  ln -s "$(command -v "$tool")" "$work/nopnpm/$tool"
done

check() {
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL: $1" >&2
  fi
}

# Runs the script from folder $1 (default: the repo's root) with PATH $2 (default: the fake pnpm
# first); combined output to $work/out, exit code to $status. Any further arguments go to the script.
run_check() {
  local from=${1:-$work/repo} path=${2:-$work/bin:$PATH}
  shift 2 2>/dev/null || shift $#
  rm -f "$work/pnpm-calls"
  (cd "$from" && PATH=$path bash "$script" "$@") >"$work/out" 2>&1
  status=$?
}

checks=(typecheck lint format:check format:md guard:floor boundaries audit:changed db:check)

# --- all green ----------------------------------------------------------------------------------
run_check
check "exits 0 when every check passes" "$([[ $status -eq 0 ]] && echo ok)"
all_ran=ok
for c in "${checks[@]}"; do
  grep -q "^$c\( \|$\)" "$work/pnpm-calls" || all_ran=
  grep -q "$c.*ok" "$work/out" || all_ran=
done
check "runs and reports each check: ${checks[*]}" "$all_ran"
check "compares the changed-code checks with origin/main" \
  "$(grep -qx 'audit:changed --base origin/main' "$work/pnpm-calls" && grep -qx 'db:check origin/main' "$work/pnpm-calls" && echo ok)"

# --- one failing check --------------------------------------------------------------------------
echo format:md >"$work/fail-check"
run_check
rm -f "$work/fail-check"
check "exits non-zero when one check fails" "$([[ $status -ne 0 ]] && echo ok)"
check "names the failing check in the last line" "$(tail -n 1 "$work/out" | grep -q 'format:md' && echo ok)"
check "shows the failing check's output" "$(grep -q 'fake format:md: something is wrong' "$work/out" && echo ok)"
check "still runs the checks after the failing one" "$(grep -q '^db:check' "$work/pnpm-calls" && echo ok)"
check "names no passing check as failed" "$(! tail -n 1 "$work/out" | grep -q 'lint' && echo ok)"

# --- from a subfolder, with another base ----------------------------------------------------------
run_check "$work/repo/apps/web" "" --base origin/other
check "runs from a subfolder of the repo" "$([[ $status -eq 0 ]] && echo ok)"
check "takes --base for the changed-code checks and the floor guard" \
  "$(grep -qx 'audit:changed --base origin/other' "$work/pnpm-calls" && grep -qx 'db:check origin/other' "$work/pnpm-calls" && grep -qx 'guard:floor --base origin/other' "$work/pnpm-calls" && echo ok)"

# --- --help ---------------------------------------------------------------------------------------
run_check "" "" --help
check "--help prints the usage and runs nothing" \
  "$([[ $status -eq 0 && ! -f $work/pnpm-calls ]] && grep -q 'Usage' "$work/out" && echo ok)"

run_check "" "" --nonsense
check "an unknown argument fails and runs nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-calls ]] && echo ok)"

# --- fails closed ---------------------------------------------------------------------------------
rmdir "$work/repo/node_modules"
run_check
check "fails without node_modules, and runs nothing" "$([[ $status -ne 0 && ! -f $work/pnpm-calls ]] && echo ok)"
check "says to run pnpm install" "$(grep -q 'pnpm install' "$work/out" && echo ok)"
mkdir "$work/repo/node_modules"

run_check "" "$work/nopnpm"
check "fails without pnpm on PATH" "$([[ $status -ne 0 ]] && echo ok)"
check "says how to get pnpm" "$(grep -q 'corepack enable' "$work/out" && echo ok)"

run_check "$work" ""
check "fails outside a git repo" "$([[ $status -ne 0 && ! -f $work/pnpm-calls ]] && echo ok)"

echo "pr-check: $pass passed, $fail failed"
((fail == 0))
