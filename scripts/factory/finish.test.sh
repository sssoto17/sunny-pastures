#!/usr/bin/env bash
# Tests for finish.sh through its command line: real git against a throwaway bare origin, a stub
# scripts/open-pr.sh beside a copy of the factory scripts (so finish.sh runs the stub, never the
# real one), and the REST fake gh (scripts/lib/gh-rest-fake.sh) on PATH, which refuses every
# subcommand but `gh api`, so a `gh pr create` would fail the suite. factory-done.sh runs for real
# against the fake, which counts the dispatches.
# Run: bash scripts/factory/finish.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/finish-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/tree/scripts/factory"
cp "$here/../lib/gh-rest-fake.sh" "$work/bin/gh"
cp "$here/finish.sh" "$here/factory-done.sh" "$here/split-size.sh" "$work/tree/scripts/factory/"
chmod +x "$work/bin/gh" "$work/tree/scripts/factory/"*
script=$work/tree/scripts/factory/finish.sh
st=$work/gh
R=repos/sssoto17/sunny-pastures
export FACTORY_DONE_WAIT=0 FACTORY_PUSH_WAIT=0 OPEN_PR_LOG=$work/open-pr.log OPEN_PR_FAIL=$work/open-pr.fail
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

# The stub open-pr.sh: logs its arguments, prints a PR number, or fails as the real one can.
# With $OPEN_PR_FAIL.noise it exits 0 but prints no number.
cat >"$work/tree/scripts/open-pr.sh" <<'F'
#!/usr/bin/env bash
printf '%s\n' "$@" >"$OPEN_PR_LOG"
[[ -e $OPEN_PR_FAIL ]] && { echo "open-pr: the open-pr run failed (failure)" >&2; exit 1; }
[[ -e $OPEN_PR_FAIL.noise ]] && { echo "something else"; exit 0; }
echo 801
F
chmod +x "$work/tree/scripts/open-pr.sh"

BR=723-build-cycle
TRAILER='Factory-Run: issue 723'
reset() { # -> a clone on $BR with one commit carrying the trailer, nothing pushed yet
  rm -rf "$st" "$work/origin.git" "$work/repo" "$OPEN_PR_LOG" "$OPEN_PR_FAIL" "$OPEN_PR_FAIL.noise"
  mkdir -p "$st"
  printf '%s\n' "[[ \"\$method \$path\" == \"POST $R/dispatches\" ]] || return 1" 'out=""' >"$st/hook"
  git init -q --bare -b main "$work/origin.git"
  git clone -q "$work/origin.git" "$work/repo" 2>/dev/null
  repo=$work/repo
  git -C "$repo" commit -q --allow-empty -m init
  git -C "$repo" push -q origin main 2>/dev/null
  git -C "$repo" switch -q -c "$BR"
  commit "feat(x): one (#723)" "$TRAILER"
  printf 'chore(tools): the cycle (#723)\n\nPart of #723\n' >"$work/body.md"
}
commit() { # subject [trailer]
  echo "$1" >>"$repo/f" && git -C "$repo" add f
  if [[ -n ${2:-} ]]; then git -C "$repo" commit -qm "$1" --trailer "$2"; else git -C "$repo" commit -qm "$1"; fi
}
run() { # args... -> code, out, err, last
  out=$(cd "$repo" && PATH="$work/bin:$PATH" bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
  last=${out##*$'\n'}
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
pushed() { git -C "$work/origin.git" rev-parse -q --verify "refs/heads/$BR" >/dev/null; }
# Every gh call was `gh api` (the fake logs each call's arguments, then `--`): no `gh pr create`.
no_pr_create() { test "$(grep -c -- '^--$' "$st/calls")" -eq "$(grep -cx api "$st/calls")"; }

# --- go: push, open the PR through open-pr.sh, wake the sweep, end ready ----------------------
reset
run open 723 "$BR" "$work/body.md" --label review:admin
check 'open: exits 0' test "$code" -eq 0
check 'open: the branch is on origin' pushed
check 'open: open-pr.sh got the label, the branch and the body' test "$(cat "$OPEN_PR_LOG")" == \
  $'--label\nreview:admin\n'"$BR"$'\n'"$work/body.md"
check 'open: factory-done sent exactly once' test "$(sends)" -eq 1
check 'open: the last line is FACTORY ready' test "$last" == "FACTORY ready: $BR"
check 'open: names the PR on stderr' grep -q '#801' <<<"$err"
check 'open: never gh pr create' no_pr_create
# The sweep counts the PR as the factory's by this trailer: its gather's own regex, read from it.
gather=$here/../../.github/scripts/factory-sweep-gather.sh
sweep_re=$(sed -n "s/^trailer='\(.*\)'$/\1/p" "$gather")
counted() { git -C "$repo" log -1 --format=%B "$BR" | jq -Rse --arg re "$sweep_re" 'test($re)' >/dev/null; }
check "open: the sweep's regex is found" test -n "$sweep_re"
check "open: the sweep's regex reads the commit as the factory's" counted

# A merge commit carrying the trailer counts like any other.
reset
git -C "$repo" switch -q main && echo m >"$repo/m" && git -C "$repo" add m && git -C "$repo" commit -qm 'main moved'
git -C "$repo" push -q origin main 2>/dev/null
git -C "$repo" switch -q "$BR" && git -C "$repo" merge -q --no-edit main -m "Merge main" -m "$TRAILER"
run open 723 "$BR" "$work/body.md"
check 'merge with the trailer: ready' test "$last" == "FACTORY ready: $BR"
check 'merge with the trailer: no label passed' test "$(head -n1 "$OPEN_PR_LOG")" == "$BR"

# --- open-pr fails: stopped, the sweep still woken once ----------------------------------------
reset
touch "$OPEN_PR_FAIL"
run open 723 "$BR" "$work/body.md"
check 'open-pr fails: exits 1' test "$code" -eq 1
check 'open-pr fails: factory-done sent exactly once' test "$(sends)" -eq 1
check 'open-pr fails: the last line says why' test "$last" == "FACTORY stopped: scripts/open-pr.sh failed for $BR (its stderr names the run)"

# --- open-pr exits 0 without a PR number: stopped, not ready ---------------------------------
reset
touch "$OPEN_PR_FAIL.noise"
run open 723 "$BR" "$work/body.md"
check 'no PR number: exits 1' test "$code" -eq 1
check 'no PR number: factory-done sent exactly once' test "$(sends)" -eq 1
check 'no PR number: the last line says why' test "$last" == "FACTORY stopped: scripts/open-pr.sh printed no PR number for $BR"

# --- the PR opens but the dispatch is down: ready, exit 1, one factory-done call (its 3 tries) --
reset
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_dispatches"
run open 723 "$BR" "$work/body.md"
check 'ready, dispatch down: exits 1' test "$code" -eq 1
check 'ready, dispatch down: the line is still FACTORY ready' test "$last" == "FACTORY ready: $BR"
check 'ready, dispatch down: one factory-done call, its 3 tries, no more' test "$(sends)" -eq 3
check 'ready, dispatch down: says the sweep was not woken' grep -q 'not sent' <<<"$err"

# --- the push fails every try: stopped, no PR asked for, the sweep woken once ------------------
reset
git -C "$repo" remote set-url origin "$work/nowhere.git"
run open 723 "$BR" "$work/body.md"
check 'push fails: exits 1' test "$code" -eq 1
check 'push fails: open-pr.sh never ran' test ! -e "$OPEN_PR_LOG"
check 'push fails: factory-done sent exactly once' test "$(sends)" -eq 1
check 'push fails: the last line says why' test "$last" == "FACTORY stopped: git push of $BR failed after 4 tries"

# --- stop: the triage stop and every other stop ------------------------------------------------
reset
run stop 'needs decision: which   seed
range?'
check 'stop: exits 0' test "$code" -eq 0
check 'stop: factory-done sent exactly once' test "$(sends)" -eq 1
check 'stop: one FACTORY line, whitespace folded' test "$out" == 'FACTORY stopped: needs decision: which seed range?'
check 'stop: nothing pushed, no PR' test ! -e "$OPEN_PR_LOG"

# The reason from a file passes through untouched, backticks and $( included (#767 review: the
# self-edit guard refuses them on a command line that names scripts/factory).
reset
printf '%s\n' 'needs decision: should `foo` use $(bar) or <(baz)?' >"$work/reason"
run stop --reason-file "$work/reason"
check 'reason file: exits 0' test "$code" -eq 0
check 'reason file: the reason untouched' test "$out" == 'FACTORY stopped: needs decision: should `foo` use $(bar) or <(baz)?'
check 'reason file: factory-done sent exactly once' test "$(sends)" -eq 1
for args in "stop --reason-file" "stop --reason-file $work/missing" "stop --reason-file $work/reason extra"; do
  reset
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $args
  check "reason file ($args): exits 2" test "$code" -eq 2
  check "reason file ($args): no dispatch" test "$(sends)" -eq 0
done

reset
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_dispatches"
run stop 'a check stayed red'
check 'stop, dispatch down: still ends with the line' test "$last" == 'FACTORY stopped: a check stayed red'
check 'stop, dispatch down: exits 1' test "$code" -eq 1
check 'stop, dispatch down: says the sweep was not woken' grep -q 'not sent' <<<"$err"

# --- stop --push: the branch kept for an attended split (#783) -------------------------------
reset
printf '%s\n' 'over the split size: 470 lines; cut: the fake, then its callers' >"$work/reason"
run stop --reason-file "$work/reason" --push "$BR"
check 'stop --push: exits 0' test "$code" -eq 0
check 'stop --push: the branch is on origin' pushed
check 'stop --push: no PR' test ! -e "$OPEN_PR_LOG"
check 'stop --push: factory-done sent exactly once' test "$(sends)" -eq 1
check 'stop --push: the line is the reason' test "$out" == 'FACTORY stopped: over the split size: 470 lines; cut: the fake, then its callers'

reset
git -C "$repo" remote set-url origin "$work/nowhere.git"
run stop 'over the split size' --push "$BR"
check 'stop --push, push fails: exits 1' test "$code" -eq 1
check 'stop --push, push fails: factory-done sent exactly once' test "$(sends)" -eq 1
check 'stop --push, push fails: the line says so' test "$last" == "FACTORY stopped: over the split size (and git push of $BR failed after 4 tries)"

# --- refusals: fixable by the run, so nothing is sent and no FACTORY line printed --------------
refused() { # name
  check "$1: exits 2" test "$code" -eq 2
  check "$1: nothing pushed" test "$(pushed && echo y || echo n)" == n
  check "$1: no dispatch" test "$(sends)" -eq 0
  check "$1: no FACTORY line" test "$(grep -c '^FACTORY' <<<"$out")" -eq 0
}
reset
commit 'fix(x): no trailer (#723)'
run open 723 "$BR" "$work/body.md"
refused 'a commit without the trailer'
check 'a commit without the trailer: names it and the fix' grep -q 'Factory-Run: issue 723' <<<"$err"

reset
commit 'fix(x): another issue (#723)' 'Factory-Run: issue 7230'
run open 723 "$BR" "$work/body.md"
refused "another issue's trailer"

reset
echo dirty >"$repo/g"
run open 723 "$BR" "$work/body.md"
refused 'a dirty tree'

reset
git -C "$repo" switch -q -c 723-empty main
run open 723 723-empty "$work/body.md"
refused 'no commits past origin/main'

reset
git -C "$repo" switch -q main
run open 723 "$BR" "$work/body.md"
refused 'another branch checked out'

# A diff that touches tests/acceptance/ (ADR-0012, D14), added or removed: the run drops it.
reset
mkdir -p "$repo/tests/acceptance" && echo x >"$repo/tests/acceptance/a.test.ts"
git -C "$repo" add tests && git -C "$repo" commit -qm 'test(x): acceptance (#723)' --trailer "$TRAILER"
run open 723 "$BR" "$work/body.md"
refused 'a diff under tests/acceptance/'
check 'a diff under tests/acceptance/: no PR' test ! -e "$OPEN_PR_LOG"
check 'a diff under tests/acceptance/: names the path and D14' grep -q 'tests/acceptance/.*D14' <<<"$err"
run stop 'why' --push "$BR"
refused 'stop --push, a diff under tests/acceptance/'

# Over the split size (CONSTRAINTS.md): open refuses, and names the stop that keeps the branch.
reset
seq 401 >"$repo/big" && git -C "$repo" add big && git -C "$repo" commit -qm 'feat(x): big (#723)' --trailer "$TRAILER"
run open 723 "$BR" "$work/body.md"
refused 'over the split size'
check 'over the split size: no PR' test ! -e "$OPEN_PR_LOG"
check 'over the split size: names the count and the stop' grep -q "402 counted lines.*--push $BR" <<<"$(tr '\n' ' ' <<<"$err")"

# stop --push checks the branch as open does.
reset
echo dirty >"$repo/g"
run stop 'over the split size' --push "$BR"
refused 'stop --push, a dirty tree'
reset
commit 'fix(x): no trailer (#723)'
run stop 'over the split size' --push "$BR"
refused 'stop --push, a commit without the trailer'

reset
for args in "open 723 724-build-cycle $work/body.md" "open 723 claude/x $work/body.md" \
  "open 723 723-Build $work/body.md" "open 723 $BR $work/missing.md" "open 723 $BR $work/body.md --label" \
  "open x $BR $work/body.md" "open 723 723-no-such-branch $work/body.md" "stop" "stop  " "" "close 723" \
  "stop why --push" "stop why --push $BR extra" "stop why --keep $BR" "stop why --push main" "stop why --push 723-Build"; do
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $args
  refused "arguments ($args)"
done

printf '%s: %d passed, %d failed\n' "$(basename "$0")" "$pass" "$fail"
((fail == 0))
