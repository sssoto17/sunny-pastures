#!/usr/bin/env bash
# Tests for factory-done.sh through its command line, with `gh` replaced by the REST fake
# (scripts/lib/gh-rest-fake.sh) on PATH, which never reaches GitHub. The fake's hook answers the
# one write, POST repos/…/dispatches, and the suite counts those calls.
# Run: bash scripts/factory/factory-done.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/factory-done-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
cp "$here/../lib/gh-rest-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
script=$here/factory-done.sh
st=$work/gh
R=repos/sssoto17/sunny-pastures
export FACTORY_DONE_WAIT=0

reset() {
  rm -rf "$st"
  mkdir -p "$st"
  # The dispatch answers 204 with no body, as GitHub does.
  printf '%s\n' "[[ \"\$method \$path\" == \"POST $R/dispatches\" ]] || return 1" 'out=""' >"$st/hook"
}
run() { # args... -> code, out, err
  out=$(cd "$work" && PATH="$work/bin:$PATH" bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
}
check() { # name command...
  if "${@:2}"; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n' "$1" "$code" "$out" "$err"
  fi
}
sends() { cat "$st/tokens" 2>/dev/null | grep -c " POST $R/dispatches\$"; }

reset
run
check 'sent: exits 0' test "$code" -eq 0
check 'sent: one dispatch' test "$(sends)" -eq 1
check 'sent: event type factory-done' grep -qx 'event_type=factory-done' "$st/calls"
check 'sent: says so on stderr, nothing on stdout' test "$out" == '' -a "$err" == 'factory-done: sent'
check 'sent: only REST calls' test "$(grep -c graphql "$st/calls")" -eq 0

# A failed send is tried again; it stops at the first that lands.
reset
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_dispatches.1"
run
check 'retry: exits 0' test "$code" -eq 0
check 'retry: lands on the second try' test "$(sends)" -eq 2

# Three failures: not sent, exit 1, and it says so.
reset
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_dispatches"
run
check 'never lands: exits 1' test "$code" -eq 1
check 'never lands: three tries, no more' test "$(sends)" -eq 3
check 'never lands: says so' grep -q 'not sent' <<<"$err"

reset
run extra
check 'arguments: refused with 2' test "$code" -eq 2
check 'arguments: nothing sent' test "$(sends)" -eq 0

printf '%s: %d passed, %d failed\n' "$(basename "$0")" "$pass" "$fail"
((fail == 0))
