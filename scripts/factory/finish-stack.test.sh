#!/usr/bin/env bash
# Tests for finish.sh's stack endings (#1113; ADR-0012, section 9) through its command line: `stack`,
# and `revise` and `conflict` on a PR in a stack. Real git against a throwaway bare origin, the real
# scripts/stack.sh and factory-route.mjs, and the fake gh that stands in for the workflows
# (scripts/lib/gh-fake.sh), so what is checked is the PRs, the stack and the branches a run leaves.
# Run: bash scripts/factory/finish-stack.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
script=$here/finish.sh
route=$here/../../.github/scripts/factory-route.mjs
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/finish-stack-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
cp "$here/../lib/gh-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export FACTORY_DONE_WAIT=0 OPEN_PR_POLL=0 PR_DRAFT_POLL=0 STACK_WAIT_POLL=0 STACK_WAIT_TIMEOUT=2
export FAKE_WORKFLOW_SCRIPT=$here/../../.github/scripts/open-pr.sh
st=$work/gh
R=repos/sssoto17/sunny-pastures
B=7-map

g() { git -C "$repo" "$@"; }
commit() { # file trailer
  echo "$1 $RANDOM" >>"$repo/$1" && g add "$1" && g commit -qm "feat(x): $1 (#7)" --trailer "Factory-Run: $2"
}
steps() { # branch... : records the route's steps for a .txt file at each tip, then goes to the top
  local b s
  for b in "$@"; do
    g switch -q "$b"
    for s in check:fast test:related; do (cd "$repo" && node "$route" "done" "$s" >/dev/null); done
  done
  g switch -q "$B"
}
reset() { # -> three parts, checked, nothing pushed
  rm -rf "$st" "$work/remote.git" "$work/repo"
  mkdir -p "$st/pulls" "$st/stacks" "$st/runs"
  echo 400 >"$st/next"
  echo review:admin >"$st/labels"
  git init -q --bare -b main "$work/remote.git"
  git clone -q "$work/remote.git" "$work/repo" 2>/dev/null
  repo=$work/repo
  g commit -q --allow-empty -m init && g push -q origin main 2>/dev/null
  g switch -q -c "$B"
  commit a.txt 'issue 7' && g branch "$B-p1"
  commit b.txt 'issue 7' && g branch "$B-p2"
  commit c.txt 'issue 7'
  steps "$B-p1" "$B-p2" "$B"
  printf 'feat(x): one (#7)\n\nPart of #7\n' >"$work/1.md"
  printf 'feat(x): two (#7)\n\nPart of #7\n' >"$work/2.md"
  printf 'feat(x): three (#7)\n\nCloses #7\n' >"$work/3.md"
}
bodies=("$work/1.md" "$work/2.md" "$work/3.md")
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
says() { grep -qF -- "$1" <<<"$err"; }
remote() { git -C "$work/remote.git" rev-parse -q --verify "refs/heads/$1" || echo none; }
done_sent() { cat "$st/dispatches" 2>/dev/null | jq -s '[.[] | select(.event_type == "factory-done")] | length'; }
prs() { jq -rs 'sort_by(.number) | .[] | "\(.number) \(.head.ref) on \(.base.ref) by \(.user.login) draft=\(.draft)"' "$st"/pulls/*.json 2>/dev/null; }
refused() { # name : nothing left the clone
  check "$1: exits 2" test "$code" -eq 2
  check "$1: no FACTORY line" test -z "$out"
  check "$1: factory-done not sent" test "$(done_sent)" -eq 0
}
unopened() { # name
  refused "$1"
  check "$1: nothing pushed" test "$(remote "$B-p1") $(remote "$B")" == 'none none'
  check "$1: no PR" test -z "$(prs)"
}

# --- stack: the run's parts open as one native stack, ready ------------------------------------
reset
run stack 7 "$B" "${bodies[@]}" --label "$B-p2=review:admin"
check 'stack: exits 0' test "$code" -eq 0
check 'stack: ends ready on the top part' test "$last" == "FACTORY ready: $B"
check 'stack: one PR a part, each on the one below, by the App, ready' test "$(prs)" == \
  "400 $B-p1 on main by sunny-factory[bot] draft=false
401 $B-p2 on $B-p1 by sunny-factory[bot] draft=false
403 $B on $B-p2 by sunny-factory[bot] draft=false"
check 'stack: the three are one stack' test "$(jq -c .prs "$st"/stacks/*.json)" == '[400,401,403]'
check 'stack: the label on the part it names' test \
  "$(jq -rs 'map(select(.client_payload.labels == "review:admin") | .client_payload.branch) | join(" ")' "$st/dispatches")" == "$B-p2"
check 'stack: factory-done sent once' test "$(done_sent)" -eq 1

# --- stack: what stops it, before anything leaves --------------------------------------------
reset
g branch -D -q "$B-p1" "$B-p2"
run stack 7 "$B" "${bodies[@]}"
unopened 'no part branches'

reset
run stack 7 "$B" "$work/1.md" "$work/3.md"
unopened 'a body file short'

reset
commit c.txt 'issue 7'
run stack 7 "$B" "${bodies[@]}"
unopened 'the top part unchecked at its tip'
check 'the top part unchecked: names the step' says 'required step `check:fast`'

reset
g switch -q "$B-p1" && commit a.txt 'issue 7' && g switch -q "$B"
run stack 7 "$B" "${bodies[@]}"
unopened 'a fix in a lower part, not carried up'
check 'not carried up: names the way' says "git rebase --update-refs $B-p1"
g rebase -q --update-refs "$B-p1" "$B" 2>/dev/null
run stack 7 "$B" "${bodies[@]}"
unopened 'carried up, not checked again'
steps "$B-p1" "$B-p2" "$B"
run stack 7 "$B" "${bodies[@]}"
check 'carried up and checked: ready' test "$last" == "FACTORY ready: $B"

reset
seq 401 >"$repo/b.txt" && g commit -qam 'feat(x): big (#7)' --trailer 'Factory-Run: issue 7' && g branch -f "$B-p2"
commit c.txt 'issue 7'
steps "$B-p2" "$B"
run stack 7 "$B" "${bodies[@]}"
unopened 'a part over the split size'
check 'over the split size: names the part and the stop' says "$B-p2 is over the split size"

reset
g branch -f "$B-p2" "$B"
run stack 7 "$B" "${bodies[@]}"
unopened 'a part with no commits of its own'

reset
g switch -q -c side main && commit d.txt 'issue 7' && g switch -q "$B" &&
  g merge -q --no-ff side -m 'Merge side (#7)' -m 'Factory-Run: issue 7' && steps "$B"
run stack 7 "$B" "${bodies[@]}"
unopened 'a merge commit in a part'

reset
printf 'feat(x): one (#7)\n\nPart of #7, which part 3 closes #7\n' >"$work/1.md"
run stack 7 "$B" "${bodies[@]}"
unopened "a lower part's body that closes the issue"
printf 'feat(x): one (#7)\n\nPart of #7\n' >"$work/1.md"
printf 'feat(x): three (#7)\n\nPart of #7\n' >"$work/3.md"
run stack 7 "$B" "${bodies[@]}"
unopened "a top part's body that doesn't close it"

reset # once: each is refused, so none changes it
for args in "stack 7 $B" "stack x $B $work/1.md" "stack 7 $B $work/none.md" "stack 7 $B $work/1.md --label"; do
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $args
  unopened "arguments ($args)"
done

# --- stack: stack.sh fails halfway: stopped, and said on the part that is open -------------------
reset
echo 'gh: Server Error (HTTP 502)' >"$st/fail_POST_${R//\//_}_stacks"
run stack 7 "$B" "${bodies[@]}"
check 'half opened: exits 1' test "$code" -eq 1
check 'half opened: the line says why' test "$last" == "FACTORY stopped: scripts/stack.sh open failed twice for $B (its stderr says why)"
check 'half opened: said on the lowest part' grep -q "PR #400 stopped with only some of the stack's parts open" "$st/posted_400"
check 'half opened: factory-done sent once' test "$(done_sent)" -eq 1

# --- revise: a fix in a lower part, carried up, updates the parts above --------------------------
printf 'Fixed:\n1. the guard: abc1234\n' >"$work/note.md"
reset_open() { # the stack open, in a fresh clone as a revise run has it, every part checked out
  reset
  run stack 7 "$B" "${bodies[@]}"
  rm "$st/dispatches"
  rm -rf "$repo"
  git clone -q "$work/remote.git" "$repo"
  g switch -q "$B-p1" && g switch -q "$B-p2" && g switch -q "$B"
  was1=$(remote "$B-p1") was2=$(remote "$B-p2") was3=$(remote "$B")
}
kept() { test "$(remote "$B-p1") $(remote "$B-p2") $(remote "$B")" == "$was1 $was2 $was3"; }
fix_p2() { g switch -q "$B-p2" && commit b.txt "$1" && g switch -q "$B" && g rebase -q --update-refs "$B-p2" "$B" 2>/dev/null; }

reset_open
fix_p2 'revise 401'
steps "$B-p2" "$B"
run revise 401 "$B" "$work/note.md" --label review:admin
check 'revise: exits 0' test "$code" -eq 0
check 'revise: ends ready on the top part' test "$last" == "FACTORY ready: $B"
check 'revise: the part below the fix keeps its head' test "$(remote "$B-p1")" == "$was1"
check 'revise: the fixed part and the one above are pushed' test "$(remote "$B-p2") $(remote "$B")" == "$(g rev-parse "$B-p2" "$B" | paste -sd' ')"
check 'revise: the part above holds the fix' git -C "$work/remote.git" merge-base --is-ancestor "$B-p2" "$B"
check 'revise: every part is ready again' test "$(prs | grep -c 'draft=false')" -eq 3
check 'revise: the comment on the PR the round is for' grep -q 'the guard: abc1234' "$st/posted_401"
check 'revise: factory-done sent once' test "$(done_sent)" -eq 1

# A second round on the same PR: the rebased trailer of the first isn't this round's.
rm "$st/dispatches"
was1=$(remote "$B-p1") was2=$(remote "$B-p2") was3=$(remote "$B")
fix_p2 'issue 7'
steps "$B-p2" "$B"
run revise 401 "$B" "$work/note.md"
refused "revise, only an earlier round's trailer"
check "revise, only an earlier round's trailer: nothing pushed" kept

reset_open
fix_p2 'revise 401'
steps "$B"
run revise 401 "$B" "$work/note.md"
refused 'revise, the fixed part unchecked'
check 'revise, the fixed part unchecked: nothing pushed' kept
check 'revise, the fixed part unchecked: names it' says "$B-p2 isn't checked on its own"

reset_open
g switch -q "$B-p2" && commit b.txt 'revise 401' && g switch -q "$B"
run revise 401 "$B" "$work/note.md"
refused 'revise, not carried up'
check 'revise, not carried up: nothing pushed' kept

reset_open
fix_p2 'revise 401'
steps "$B-p2" "$B"
run revise 401 "$B-p2" "$work/note.md"
refused 'revise, not on the top part'

# Someone pushed to a part meanwhile: stack.sh refuses to push over it.
reset_open
fix_p2 'revise 401'
steps "$B-p2" "$B"
git clone -q -b "$B" "$work/remote.git" "$work/other" && git -C "$work/other" commit -q --allow-empty -m theirs &&
  git -C "$work/other" push -q origin "$B" 2>/dev/null
rm -rf "$work/other"
was3=$(remote "$B")
run revise 401 "$B" "$work/note.md"
refused "revise, a part that moved on origin"
check 'revise, a part that moved on origin: nothing pushed over it' kept

# --- conflict: the stack rebased onto main, resolved in the part that conflicts --------------------
main_takes() { # file : main changes it too, so the part that adds it conflicts
  git clone -q "$work/remote.git" "$work/other" 2>/dev/null
  echo theirs >"$work/other/$1"
  git -C "$work/other" add "$1" && git -C "$work/other" commit -qm "main: $1" &&
    git -C "$work/other" push -q origin main 2>/dev/null
  rm -rf "$work/other"
  g fetch -q origin main
}
rebase_onto_main() { # file : resolves it where the rebase stops, keeping both sides
  g rebase -q --update-refs origin/main "$B" >/dev/null 2>&1 && return 1
  stopped=$(g log -1 --format=%s REBASE_HEAD)
  printf 'theirs\nours\n' >"$repo/$1"
  g add "$1" && g -c core.editor=true rebase --continue >/dev/null 2>&1
}

reset_open
main_takes b.txt
check 'conflict: the rebase stops once' rebase_onto_main b.txt
check 'conflict: it stops in the part that caused it' test "$stopped" == 'feat(x): b.txt (#7)'
run conflict 401 "$B"
check 'conflict: exits 0' test "$code" -eq 0
check 'conflict: ends merged on the top part' test "$last" == "FACTORY merged: $B"
check 'conflict: every part is pushed' test "$(remote "$B-p1") $(remote "$B-p2") $(remote "$B")" == \
  "$(g rev-parse "$B-p1" "$B-p2" "$B" | paste -sd' ')"
check 'conflict: each part is on the one below, and the first on main' test "$(git -C "$work/remote.git" \
  log --format=%s main.."$B" | paste -sd' ')" == 'feat(x): c.txt (#7) feat(x): b.txt (#7) feat(x): a.txt (#7)'
check 'conflict: the part holds the resolution' test "$(git -C "$work/remote.git" show "$B-p2:b.txt" | paste -sd' ')" == 'theirs ours'
check 'conflict: every part is ready again' test "$(prs | grep -c 'draft=false')" -eq 3
check 'conflict: factory-done sent once' test "$(done_sent)" -eq 1

reset_open
main_takes b.txt
run conflict 401 "$B"
refused 'conflict, not rebased'
check 'conflict, not rebased: names the way' says 'git rebase --update-refs origin/main'
g merge -q origin/main >/dev/null 2>&1
echo both >"$repo/b.txt" && g add b.txt && g commit -qm 'Merge origin/main (#7)' --trailer 'Factory-Run: conflict 401'
run conflict 401 "$B"
refused 'conflict, main merged in'
check 'conflict, main merged in: nothing pushed' kept

reset_open
run conflict 401 "$B"
refused 'conflict, nothing moved'

reset_open
main_takes b.txt
rebase_onto_main b.txt
g switch -q "$B-p2"
run conflict 401 "$B-p2"
refused 'conflict, not on the top part'
check 'conflict, not on the top part: nothing pushed' kept

# --- revise on a stack that also conflicts: one run does both (D12) ---------------------------------
reset_open
main_takes b.txt
rebase_onto_main b.txt
fix_p2 'revise 401'
steps "$B-p1" "$B-p2" "$B"
run revise 401 "$B" "$work/note.md"
check 'revise and conflict: ends ready on the top part' test "$last" == "FACTORY ready: $B"
check 'revise and conflict: every part is pushed' test "$(remote "$B-p1") $(remote "$B-p2") $(remote "$B")" == \
  "$(g rev-parse "$B-p1" "$B-p2" "$B" | paste -sd' ')"
check 'revise and conflict: the stack is on main' git -C "$work/remote.git" merge-base --is-ancestor main "$B-p1"

printf '%s: %d passed, %d failed\n' "$(basename "$0")" "$pass" "$fail"
((fail == 0))
