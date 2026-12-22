#!/usr/bin/env bash
# Tests for finish.sh through its command line: real git against a throwaway bare origin, a stub
# scripts/open-pr.sh beside a copy of the factory scripts (so finish.sh runs the stub, never the
# real one), and the REST fake gh (scripts/lib/gh-rest-fake.sh) on PATH, which refuses every
# subcommand but `gh api`, so a `gh pr create` would fail the suite. factory-done.sh runs for real
# against the fake, which counts the dispatches. A stack's endings are finish-stack.test.sh's.
# Run: bash scripts/factory/finish.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/finish-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/tree/scripts/factory"
cp "$here/../lib/gh-rest-fake.sh" "$work/bin/gh"
cp "$here/finish.sh" "$here/factory-done.sh" "$here/split-size.sh" "$here/plan-comment.sh" "$work/tree/scripts/factory/"
chmod +x "$work/bin/gh" "$work/tree/scripts/factory/"*
mkdir -p "$work/tree/.github/scripts"
cp "$here/../../.github/scripts/"{stack-base-guard,diff}.mjs "$work/tree/.github/scripts/"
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
# The sweep counts the PR as the factory's by this trailer: the grammar of factory-rules.mjs, which
# its classifyCommits reads with, through the module's `trailer` CLI (#781).
rules=$here/../../.github/scripts/factory-rules.mjs
trailer_of() { git -C "$repo" log -1 --format=%B "$1" | node "$rules" trailer; }
counted() { test "$(trailer_of "$BR")" == "$1"; }
not_counted() { trailer_of main >/dev/null; test $? -eq 1; }
check "open: the module's grammar reads the commit as the factory's" counted 'issue 723'
check "open: the module's grammar reads main's commit, without it, as no one's" not_counted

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

# --- PR runs (#711): revise, conflict and the cap, on PR #801 from $BR --------------------------
# git as finish.sh runs it, each call logged: a PR run never rebases and never force-pushes.
cat >"$work/bin/git" <<F
#!/usr/bin/env bash
printf '%s\n' "\$*" >>"$work/git.log"
exec $(command -v git) "\$@"
F
chmod +x "$work/bin/git"
PR=801
reset_pr() { # -> $BR pushed as PR #801's head, the fake answering for the PR and its writes
  reset
  git -C "$repo" push -q origin "$BR" 2>/dev/null
  old=$(git -C "$repo" rev-parse HEAD)
  mkdir -p "$st/get/$R/pulls"
  echo '[]' >"$st/get/$R/stacks" # in no stack
  printf '{"state":"open","head":{"ref":"%s"},"user":{"login":"sunny-factory[bot]"}}\n' "$BR" >"$st/get/$R/pulls/$PR"
  cat >"$st/hook" <<H
case "\$method \$path" in
  "POST $R/dispatches") out="" ;;
  "POST $R/issues/$PR/comments") jq -r .body <<<"\$input" >"\$st/comment" ; out='{}' ;;
  "POST $R/issues/$PR/labels") jq -c '.labels' <<<"\$input" >>"\$st/labels" ; out='[]' ;;
  "PATCH $R/issues/comments/900") jq -r .body <<<"\$input" >"\$st/plan" ; out='{"id": 900}' ;;
  *) return 1 ;;
esac
H
  rm -f "$work/git.log"
  printf 'Fixed in this round:\n1. the missing guard: abc1234\n' >"$work/note.md"
}
remote_head() { git -C "$work/origin.git" rev-parse "refs/heads/$BR"; }
# The old head is an ancestor of the new one on origin, and the new one is what was committed.
kept_history() { git -C "$work/origin.git" merge-base --is-ancestor "$old" "$(remote_head)" &&
  test "$(remote_head)" == "$(git -C "$repo" rev-parse HEAD)" && test "$(remote_head)" != "$old"; }
no_rewrite() { ! grep -Eq '(^| )(rebase|reset|filter-branch|--force[a-z-]*|-f|--amend|\+[^ ]*)( |$)' "$work/git.log"; }
pr_refused() { # name
  check "$1: exits 2" test "$code" -eq 2
  check "$1: origin keeps the old head" test "$(remote_head)" == "$old"
  check "$1: no dispatch" test "$(sends)" -eq 0
  check "$1: no comment" test ! -e "$st/comment"
  check "$1: no FACTORY line" test "$(grep -c '^FACTORY' <<<"$out")" -eq 0
}
# main moves on the same line as the branch, so the merge conflicts; resolved by hand, neither side.
conflict_on_main() {
  git -C "$repo" switch -q main && echo 'main line' >"$repo/f" && git -C "$repo" add f
  git -C "$repo" commit -qm 'main moved'
  git -C "$repo" push -q origin main 2>/dev/null
  git -C "$repo" switch -q "$BR"
  git -C "$repo" merge -q origin/main >/dev/null 2>&1
  printf 'both\n' >"$repo/f" && git -C "$repo" add f
}

# --- conflict: merge origin/main in, push plainly, end merged ---------------------------------
reset_pr
conflict_on_main
git -C "$repo" commit -q --no-edit --trailer "Factory-Run: conflict $PR"
run conflict "$PR" "$BR"
check 'conflict: exits 0' test "$code" -eq 0
check 'conflict: the last line is FACTORY merged' test "$last" == "FACTORY merged: $BR"
check 'conflict: the old head is an ancestor of the new one on origin' kept_history
check 'conflict: origin/main is in the new head' git -C "$work/origin.git" merge-base --is-ancestor main "$BR"
check 'conflict: no rebase, reset, amend or force-push was run' no_rewrite
check 'conflict: the push was a plain push' grep -qx "push -q -u origin $BR" "$work/git.log"
check "conflict: the module's grammar reads the merge as the factory's" counted "conflict $PR"
check 'conflict: factory-done sent exactly once' test "$(sends)" -eq 1
check 'conflict: no comment, no PR opened' test ! -e "$st/comment" -a ! -e "$OPEN_PR_LOG"
check 'conflict: never gh pr create' no_pr_create

# A rebase onto main rewrites the PR's history: refused, origin keeps its head.
reset_pr
git -C "$repo" switch -q main && echo 'other' >"$repo/m" && git -C "$repo" add m && git -C "$repo" commit -qm 'main moved'
git -C "$repo" push -q origin main 2>/dev/null
git -C "$repo" switch -q "$BR" && git -C "$repo" rebase -q origin/main 2>/dev/null
git -C "$repo" commit -q --allow-empty -m 'chore: after (#723)' --trailer "Factory-Run: conflict $PR"
run conflict "$PR" "$BR"
pr_refused 'conflict, rebased'
check 'conflict, rebased: names the rewrite and the fix' grep -q 'never rebase or force-push' <<<"$(tr 'A-Z' 'a-z' <<<"$err")"

reset_pr
git -C "$repo" switch -q main && echo 'other' >"$repo/m" && git -C "$repo" add m && git -C "$repo" commit -qm 'main moved'
git -C "$repo" push -q origin main 2>/dev/null && git -C "$repo" switch -q "$BR"
commit "fix(x): no merge (#723)" "Factory-Run: conflict $PR"
run conflict "$PR" "$BR"
pr_refused 'conflict, origin/main not merged in'
check 'conflict, origin/main not merged in: says so' grep -q "origin/main isn't merged" <<<"$err"

reset_pr
conflict_on_main
git -C "$repo" commit -q --no-edit --trailer "Factory-Run: issue 723"
run conflict "$PR" "$BR"
pr_refused "conflict, the issue run's trailer on the merge"

# --- revise: push, one plain comment, the label, end ready ------------------------------------
reset_pr
commit "fix(x): the guard (#723)" "Factory-Run: revise $PR"
run revise "$PR" "$BR" "$work/note.md" --label review:admin
check 'revise: exits 0' test "$code" -eq 0
check 'revise: the last line is FACTORY ready' test "$last" == "FACTORY ready: $BR"
check "revise: the module's grammar reads the commit as the factory's" counted "revise $PR"
check 'revise: the old head is an ancestor of the new one on origin' kept_history
check 'revise: no rebase, reset, amend or force-push was run' no_rewrite
check 'revise: one comment, the note then the footer' test "$(cat "$st/comment")" == \
  $'Fixed in this round:\n1. the missing guard: abc1234\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_'
check 'revise: the label added' test "$(cat "$st/labels")" == '["review:admin"]'
check 'revise: factory-done sent exactly once' test "$(sends)" -eq 1
# Its only writes: the comment, the label and the dispatch. No review, thread reply or resolve.
check 'revise: writes nothing else' test "$(grep -v " GET " "$st/tokens" | awk '{print $2, $3}' | sort | tr '\n' ';')" == \
  "POST $R/dispatches;POST $R/issues/$PR/comments;POST $R/issues/$PR/labels;"

reset_pr
commit "fix(x): the guard (#723)" "Factory-Run: revise $PR"
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_issues_${PR}_comments"
run revise "$PR" "$BR" "$work/note.md"
check 'revise, comment fails: exits 1' test "$code" -eq 1
check 'revise, comment fails: still pushed' test "$(remote_head)" != "$old"
check 'revise, comment fails: factory-done sent exactly once' test "$(sends)" -eq 1
check 'revise, comment fails: the line says so' test "$last" == "FACTORY stopped: pushed $BR, but the comment on PR #$PR failed"

reset_pr
commit "fix(x): the guard (#723)"
run revise "$PR" "$BR" "$work/note.md"
pr_refused 'revise, a commit without the trailer'
check 'revise, a commit without the trailer: names it' grep -q "Factory-Run: revise $PR" <<<"$err"

reset_pr
git -C "$repo" commit -q --amend -m 'fix(x): rewritten (#723)' --trailer "Factory-Run: revise $PR"
run revise "$PR" "$BR" "$work/note.md"
pr_refused 'revise, the old head rewritten'

for pull in '{"state":"closed","head":{"ref":"BR"},"user":{"login":"sunny-factory[bot]"}}' \
  '{"state":"open","head":{"ref":"723-other"},"user":{"login":"sunny-factory[bot]"}}' \
  '{"state":"open","head":{"ref":"BR"},"user":{"login":"someone"}}'; do
  reset_pr
  commit "fix(x): the guard (#723)" "Factory-Run: revise $PR"
  printf '%s\n' "${pull//\"BR\"/\"$BR\"}" >"$st/get/$R/pulls/$PR"
  run revise "$PR" "$BR" "$work/note.md"
  pr_refused "revise, not the factory's open PR from the branch ($pull)"
done

# A revise run on a PR GitHub reads as in conflict merges main in first (D12: one run).
reset_pr
sed -i 's/}}$/},"mergeable":false}/' "$st/get/$R/pulls/$PR"
git -C "$repo" switch -q main && echo 'other' >"$repo/m" && git -C "$repo" add m && git -C "$repo" commit -qm 'main moved'
git -C "$repo" push -q origin main 2>/dev/null && git -C "$repo" switch -q "$BR"
commit "fix(x): the guard (#723)" "Factory-Run: revise $PR"
run revise "$PR" "$BR" "$work/note.md"
pr_refused 'revise in conflict, main not merged in'
git -C "$repo" merge -q --no-ff --no-edit origin/main -m "Merge origin/main (#723)" -m "Factory-Run: revise $PR"
run revise "$PR" "$BR" "$work/note.md"
check 'revise in conflict, main merged in: ready' test "$last" == "FACTORY ready: $BR"

# A round whose commits all say conflict: revise-findings.sh would never count it.
reset_pr
commit "fix(x): the guard (#723)" "Factory-Run: conflict $PR"
run revise "$PR" "$BR" "$work/note.md"
pr_refused 'revise, no commit says revise'

# main moved on origin since the run fetched it: the merge is checked against main as it is now.
reset_pr
conflict_on_main
git -C "$repo" commit -q --no-edit --trailer "Factory-Run: conflict $PR"
git clone -q "$work/origin.git" "$work/other" 2>/dev/null
git -C "$work/other" commit -q --allow-empty -m 'main moved again' && git -C "$work/other" push -q origin main 2>/dev/null
rm -rf "$work/other"
run conflict "$PR" "$BR"
pr_refused 'conflict, main moved since'

# The label fails: no comment yet, so a run again posts exactly one.
reset_pr
commit "fix(x): the guard (#723)" "Factory-Run: revise $PR"
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_issues_${PR}_labels"
run revise "$PR" "$BR" "$work/note.md" --label review:admin
check 'revise, label fails: exits 1' test "$code" -eq 1
check 'revise, label fails: no comment posted' test ! -e "$st/comment"

# --- cap: review:admin and one comment naming the findings, nothing pushed ---------------------
reset_pr
commit "fix(x): unpushed (#723)" "Factory-Run: revise $PR"
run cap "$PR" "$work/note.md"
check 'cap: exits 0' test "$code" -eq 0
check 'cap: the line names the cap' test "$last" == "FACTORY stopped: PR #$PR is past the 2 CI-reviewer fix rounds (D7): review:admin"
check 'cap: review:admin added' test "$(cat "$st/labels")" == '["review:admin"]'
check 'cap: the comment posted' grep -q 'the missing guard' "$st/comment"
check 'cap: nothing pushed' test "$(remote_head)" == "$old"
check 'cap: factory-done sent exactly once' test "$(sends)" -eq 1

# cap acts only on the factory's open PR, as revise and conflict do.
for pull in '{"state":"closed","head":{"ref":"BR"},"user":{"login":"sunny-factory[bot]"}}' \
  '{"state":"open","head":{"ref":"BR"},"user":{"login":"someone"}}'; do
  reset_pr
  printf '%s\n' "$pull" >"$st/get/$R/pulls/$PR"
  run cap "$PR" "$work/note.md"
  pr_refused "cap, not the factory's open PR ($pull)"
  check "cap, not the factory's open PR ($pull): no label" test ! -e "$st/labels"
done

reset_pr
for args in "revise x $BR $work/note.md" "revise $PR $BR" "revise $PR $BR $work/missing.md" \
  "revise $PR $BR $work/note.md --label" "conflict $PR" "conflict $PR $BR extra" "conflict $PR claude/x" \
  "cap $PR" "cap x $work/note.md" "cap $PR $work/missing.md"; do
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $args
  pr_refused "arguments ($args)"
done

# --- stop --pr: a revise or conflict run's stop, said on the PR and in the plan (#820) ----------
# PR #801's issue is 723 (its branch); its plan comment is 900, the admin's, beside a stranger's.
reset_stop() {
  reset_pr
  mkdir -p "$st/get/$R/issues/comments" "$st/get/$R/issues/723"
  printf '%s\n' '[{"id": 899, "body": "**Factory plan**\n\nnot mine", "author_association": "NONE"},
    {"id": 900, "body": "**Factory plan**\n\n- [x] fix\n\n## Report\n\n- Mode: revise", "author_association": "OWNER"}]' \
    >"$st/get/$R/issues/723/comments"
  printf '%s\n' '{"id": 900, "body": "**Factory plan**\n\n- [x] fix\n\n## Report\n\n- Mode: revise\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_\n"}' \
    >"$st/get/$R/issues/comments/900"
}
FOOT=$'---\n_Generated by [Claude Code](https://claude.ai/code)_'
# A reason that holds what a comment must never show: a token, a key's value, a password in a URL.
# The JWT-shaped part is joined at run time: a literal one here reads as a leaked token to
# guard / code-scan (Semgrep's detected-jwt-token), and it is no token, only its shape.
jwt=$(printf '%s.%s.%s' "eyJ$(printf hbGciOiJIUzI1NiJ9)" "eyJ$(printf yb2xlIjoiYW5vbiJ9)" c2ln)
printf '%s\n' 'playwright step can'"'"'t run: no `db:start` for @someone; GH_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123 and SUPABASE_SECRET_KEY=s3cr3t-v4lue,' \
  'url postgres://user:hunter2@127.0.0.1:54322/db, jwt '"$jwt"', bare ghs_ABCDEFGHIJKLMNOPQRSTuv12,' \
  'secret key: sb_secret_N7xQ2pLk9vR4, db password=pa55w0rd, Authorization: Bearer opaqueT0ken, ```fence```' >"$work/reason"
masked='playwright step can'"'"'t run: no `db:start` for @someone; GH_TOKEN=<hidden> and SUPABASE_SECRET_KEY=<hidden> url postgres://<hidden>@127.0.0.1:54322/db, jwt <hidden>, bare <hidden>, secret key: <hidden>, db password=<hidden> Authorization: Bearer <hidden> ```fence```'

reset_stop
run stop --reason-file "$work/reason" --pr "$PR"
check 'stop --pr: exits 0' test "$code" -eq 0
check 'stop --pr: the line is the reason, as finish.sh stop prints it' test "$last" == \
  "FACTORY stopped: $(tr -s '[:space:]' ' ' <"$work/reason" | sed 's/ $//')"
check 'stop --pr: factory-done sent exactly once' test "$(sends)" -eq 1
check 'stop --pr: nothing pushed' test "$(remote_head)" == "$old"
check 'stop --pr: the PR comment quotes the stop as text, masked, the footer last' test "$(cat "$st/comment")" == \
  "The factory's run on PR #$PR stopped and pushed nothing. Its reason, as text:"$'\n\n````text\n'"FACTORY stopped: $masked"$'\n````\n\n'"The plan comment on #723 records it under **Last stop**."$'\n\n'"$FOOT"
check 'stop --pr: no secret value reaches GitHub' test "$(cat "$st/comment" "$st/plan" | grep -cE 'ghp_|ghs_|s3cr3t|hunter2|eyJ|sb_secret|pa55w0rd|opaqueT0ken')" -eq 0
check "stop --pr: the plan comment keeps the plan and the Report, the stop last" test "$(cat "$st/plan")" == \
  $'**Factory plan**\n\n- [x] fix\n\n## Report\n\n- Mode: revise\n\n'"**Last stop** (PR #$PR):"$'\n\n````text\n'"FACTORY stopped: $masked"$'\n````\n\n'"$FOOT"
check 'stop --pr: writes only the PR comment, the plan comment and the dispatch' test \
  "$(grep -v " GET " "$st/tokens" | awk '{print $2, $3}' | sort | tr '\n' ';')" == \
  "PATCH $R/issues/comments/900;POST $R/dispatches;POST $R/issues/$PR/comments;"

# A revise or conflict push that fails every try is a stop too: said on the PR and in the plan.
for mode in revise conflict; do
  reset_stop
  if [[ $mode == revise ]]; then
    commit "fix(x): the guard (#723)" "Factory-Run: revise $PR"
    args=(revise "$PR" "$BR" "$work/note.md")
  else
    conflict_on_main
    git -C "$repo" commit -q --no-edit --trailer "Factory-Run: conflict $PR"
    args=(conflict "$PR" "$BR")
  fi
  git -C "$repo" remote set-url --push origin "$work/nowhere.git"
  run "${args[@]}"
  check "$mode, push fails: exits 1" test "$code" -eq 1
  check "$mode, push fails: the line says so" test "$last" == "FACTORY stopped: git push of $BR failed after 4 tries"
  check "$mode, push fails: the stop on the PR" grep -qx "FACTORY stopped: git push of $BR failed after 4 tries" "$st/comment"
  check "$mode, push fails: and in the plan" grep -q '^\*\*Last stop\*\* (PR #801):$' "$st/plan"
  check "$mode, push fails: factory-done sent once" test "$(sends)" -eq 1
done

# A reason past 500 characters is cut in the comments, never in the line.
reset_stop
long=$(printf 'x%.0s' {1..600})
run stop "$long" --pr "$PR"
check 'stop --pr, a long reason: the line keeps it whole' test "$last" == "FACTORY stopped: $long"
check 'stop --pr, a long reason: the comment cuts it at 500' grep -qx "FACTORY stopped: $(printf 'x%.0s' {1..500})…" "$st/comment"

# Not the factory's open PR (merged meanwhile, or someone else's): nothing posted, still a stop.
for pull in '{"state":"closed","head":{"ref":"BR"},"user":{"login":"sunny-factory[bot]"}}' \
  '{"state":"open","head":{"ref":"BR"},"user":{"login":"someone"}}' \
  '{"state":"open","head":{"ref":"claude/x"},"user":{"login":"sunny-factory[bot]"}}'; do
  reset_stop
  printf '%s\n' "${pull//\"BR\"/\"$BR\"}" >"$st/get/$R/pulls/$PR"
  run stop 'nothing to act on' --pr "$PR"
  check "stop --pr, not the factory's open PR ($pull): exits 0" test "$code" -eq 0
  check "stop --pr, not the factory's open PR ($pull): the line" test "$last" == 'FACTORY stopped: nothing to act on'
  check "stop --pr, not the factory's open PR ($pull): no comment, no plan edit" test ! -e "$st/comment" -a ! -e "$st/plan"
  check "stop --pr, not the factory's open PR ($pull): says so" grep -q 'nothing posted' <<<"$err"
  check "stop --pr, not the factory's open PR ($pull): factory-done sent once" test "$(sends)" -eq 1
done

# A failed read or write still ends stopped, the line saying what wasn't posted.
reset_stop
echo 'gh: Server Error (HTTP 502)' >"$st/fail_GET_${R//\//_}_pulls_$PR"
run stop 'why' --pr "$PR"
check 'stop --pr, PR unreadable: exits 1' test "$code" -eq 1
check 'stop --pr, PR unreadable: the line says so' test "$last" == "FACTORY stopped: why (and PR #$PR couldn't be read, so nothing was posted)"
check 'stop --pr, PR unreadable: factory-done sent once' test "$(sends)" -eq 1

reset_stop
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_issues_${PR}_comments"
run stop 'why' --pr "$PR"
check 'stop --pr, comment fails: exits 1' test "$code" -eq 1
check 'stop --pr, comment fails: the line says so' test "$last" == "FACTORY stopped: why (and the comment on PR #$PR failed)"
check 'stop --pr, comment fails: factory-done sent once' test "$(sends)" -eq 1

reset_stop
echo 'gh: Server Error (HTTP 502)' >"$st/fail_PATCH_${R//\//_}_issues_comments_900"
run stop 'why' --pr "$PR"
check 'stop --pr, plan fails: exits 1' test "$code" -eq 1
check 'stop --pr, plan fails: the PR comment was posted' test -e "$st/comment"
check 'stop --pr, plan fails: the line says so' test "$last" == "FACTORY stopped: why (and the plan comment on #723 failed)"

for args in "stop why --pr" "stop why --pr x" "stop why --pr 0" "stop why --pr $PR extra" "stop why --pr $PR --push $BR"; do
  reset_stop
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $args
  pr_refused "arguments ($args)"
done

printf '%s: %d passed, %d failed\n' "$(basename "$0")" "$pass" "$fail"
((fail == 0))
