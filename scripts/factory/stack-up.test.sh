#!/usr/bin/env bash
# Tests for stack-up.sh through its command line, with a stubbed route (the JSON
# `factory-route.mjs route` prints, written here, and printed by a fake `node` for the flag form)
# and fake `docker`, `dockerd` and `pnpm` first on
# PATH. Each fake logs its call to one file, so the order of the calls is the order of the lines.
# The fake daemon "starts" by creating a file, which the fake `docker info` then finds.
# Run: bash scripts/factory/stack-up.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/stack-up-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
script=$here/stack-up.sh
mkdir -p "$work/bin"
export STACK_LOG=$work/log STACK_UP=$work/up STACK_UP_TIMEOUT=2 STACK_UP_POLL=0
cat >"$work/bin/docker" <<'F'
#!/usr/bin/env bash
echo "docker $*" >>"$STACK_LOG"
[[ $1 == info && -e $STACK_UP ]]
F
cat >"$work/bin/dockerd" <<'F'
#!/usr/bin/env bash
echo "dockerd $*" >>"$STACK_LOG"
[[ -e $STACK_UP.never ]] || touch "$STACK_UP"
F
cat >"$work/bin/pnpm" <<'F'
#!/usr/bin/env bash
echo "pnpm $*" >>"$STACK_LOG"
[[ ! -e $STACK_UP.dbfail ]]
F
cat >"$work/bin/node" <<F
#!/usr/bin/env bash
echo "node \$*" >>"\$STACK_LOG"
[[ -e \$STACK_UP.routefail ]] && { echo 'factory-route: unknown mode: x' >&2; exit 2; }
cat "$work/route.json"
F
chmod +x "$work/bin/"*

route() { # steps... -> the route JSON on $work/route.json
  jq -n --args '{rows: ["code"], steps: $ARGS.positional, personas: ["code-reviewer"]}' "$@" >"$work/route.json"
}
reset() { rm -f "$STACK_LOG" "$STACK_UP" "$STACK_UP".*; touch "$STACK_LOG"; }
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
    printf 'FAIL: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n  log: %s\n' "$1" "$code" "$out" "$err" "$(cat "$STACK_LOG")"
  fi
}
calls() { grep -cE "^($1)" "$STACK_LOG"; }

# A route without db:start starts nothing.
reset
route check:fast test:related
run route.json
check 'no db:start: exits 0' test "$code" -eq 0
check 'no db:start: no docker, no dockerd, no pnpm' test "$(wc -l <"$STACK_LOG")" -eq 0
check 'no db:start: says so' test "$out" == 'stack-up: not needed (the route has no db:start)'

# db:start: the daemon first, then the stack.
reset
route db:start check:fast db:check test:acceptance
run route.json
check 'db:start: exits 0' test "$code" -eq 0
check 'db:start: dockerd started once' test "$(calls dockerd)" -eq 1
check 'db:start: pnpm db:start once' test "$(calls 'pnpm db:start')" -eq 1
check 'db:start: the daemon before the stack' test "$(grep -oE '^(dockerd|pnpm db:start)' "$STACK_LOG" | tr '\n' ,)" == 'dockerd,pnpm db:start,'
check 'db:start: nothing else run through pnpm' test "$(calls pnpm)" -eq 1
check 'db:start: says so' test "$out" == 'stack-up: Docker and the local stack are up'

# The route on stdin (`-`), from a file or another program.
reset
route db:start
out=$(cd "$work" && PATH="$work/bin:$PATH" bash "$script" - <"$work/route.json" 2>"$work/err")
code=$?
check 'stdin: exits 0' test "$code" -eq 0
check 'stdin: the stack started' test "$(calls 'pnpm db:start')" -eq 1

# A daemon already up isn't started again (the second route after the build runs this again).
reset
touch "$STACK_UP"
route db:start
run route.json
check 'daemon up: exits 0' test "$code" -eq 0
check 'daemon up: no dockerd' test "$(calls dockerd)" -eq 0
check 'daemon up: the stack started' test "$(calls 'pnpm db:start')" -eq 1

# A daemon that never answers: exit 1, no stack.
reset
touch "$STACK_UP.never"
route db:start
run route.json
check 'daemon down: exits 1' test "$code" -eq 1
check 'daemon down: no db:start' test "$(calls 'pnpm db:start')" -eq 0
check 'daemon down: says why' grep -q 'Docker daemon' <<<"$err"

# A stack that fails to start: exit 1.
reset
touch "$STACK_UP.dbfail"
route db:start
run route.json
check 'db:start fails: exits 1' test "$code" -eq 1
check 'db:start fails: says so' grep -q 'pnpm db:start failed' <<<"$err"

# Not a route: refused, nothing started.
for bad in 'not json' '{"steps": "db:start"}' '{}'; do
  reset
  printf '%s\n' "$bad" >"$work/route.json"
  run route.json
  check "not a route ($bad): exits 2" test "$code" -eq 2
  check "not a route ($bad): nothing run" test "$(wc -l <"$STACK_LOG")" -eq 0
done
# Flags, or no argument: stack-up.sh runs the route CLI itself, as /factory's steps 4.2 and 4.4 call
# it (the self-edit guard refuses a pipe from the CLI, #766).
cli="$(cd "$here/../.." && pwd)/.github/scripts/factory-route.mjs"
reset
route db:start check:fast
run --mode issue --labels area:web,feature
check 'flags: exits 0' test "$code" -eq 0
check 'flags: the route CLI run once, with them' test "$(grep '^node' "$STACK_LOG")" == "node $cli route --mode issue --labels area:web,feature"
check 'flags: the route before the stack' test "$(grep -oE '^(node|dockerd|pnpm db:start)' "$STACK_LOG" | tr '\n' ,)" == 'node,dockerd,pnpm db:start,'
check 'flags: says so' test "$out" == 'stack-up: Docker and the local stack are up'

reset
route check:fast
run
check 'no argument: exits 0' test "$code" -eq 0
check 'no argument: the route CLI with no flags' test "$(grep '^node' "$STACK_LOG")" == "node $cli route"
check 'no argument: nothing started' test "$(calls 'dockerd|docker|pnpm')" -eq 0
check 'no argument: says so' test "$out" == 'stack-up: not needed (the route has no db:start)'

reset
touch "$STACK_UP.routefail"
route db:start
run --mode conflict
check 'route refused: exits 2' test "$code" -eq 2
check 'route refused: says so' grep -q 'factory-route.mjs route failed' <<<"$err"
check 'route refused: nothing started' test "$(calls 'dockerd|docker|pnpm')" -eq 0

# Flags the guard wouldn't let through on the CLI itself are refused before the CLI runs (#766).
for a in "--base --output=.claude/hooks/x" "--base --output=x" "--base -x" "--base ../x" \
  "--base ../../etc" "--labels a..b" "--mode -x" "--mode evil" "--mode" "--mode issue --labels" \
  "--exec x" "--base a;b" "--labels a;b" "--labels a b" "--mode issue --mode revise" \
  "--labels a --base b --labels c"; do
  reset
  route db:start
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $a
  check "flags ($a): exits 2" test "$code" -eq 2
  check "flags ($a): nothing run" test "$(wc -l <"$STACK_LOG")" -eq 0
done

for a in "missing.json" "route.json extra" "- extra"; do
  reset
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $a
  check "arguments ($a): exits 2" test "$code" -eq 2
done

printf '%s: %d passed, %d failed\n' "$(basename "$0")" "$pass" "$fail"
((fail == 0))
