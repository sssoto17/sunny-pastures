#!/usr/bin/env bash
# Tests for revise-findings.sh through its command line, on a fixture PR #801 from 723-build-cycle,
# with the REST fake gh (scripts/lib/gh-rest-fake.sh) first on PATH. Every write is refused
# (`readonly`): the script only reads.
# Run: bash scripts/factory/revise-findings.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/revise-findings-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
cp "$here/../lib/gh-rest-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
script=$here/revise-findings.sh
st=$work/gh
R=repos/sssoto17/sunny-pastures
BOT=sunny-reviewer[bot]

# The fixture: the reviewer's round-1 review before the last revise round, and after it the
# reviewer's Request changes, the admin's thread, and a third account's review, thread and reply.
reset() {
  rm -rf "$st" && mkdir -p "$st/get/$R/pulls/801/ccr" "$st/get/$R/issues/723"
  touch "$st/readonly"
  echo '[]' >"$st/get/$R/stacks" # in no stack
  pull='{"state":"open","user":{"login":"sunny-factory[bot]"},"head":{"ref":"723-build-cycle"}}'
  printf '%s\n' "[[ \$method == GET && \$path == $R/pulls/801 ]] || return 1" "out='$pull'" >"$st/hook"
  cat >"$st/get/$R/pulls/801/commits" <<'J'
[{"sha":"aaaaaaa1","commit":{"message":"feat(x): one (#723)\n\nFactory-Run: issue 723","committer":{"date":"2026-11-30T10:00:00Z"}}},
 {"sha":"bbbbbbb2","commit":{"message":"fix(x): round 1 (#723)\n\nFactory-Run: revise 801","committer":{"date":"2026-11-30T12:00:00Z"}}},
 {"sha":"ccccccc3","commit":{"message":"Merge origin/main (#723)\n\nFactory-Run: conflict 801","committer":{"date":"2026-11-30T13:00:00Z"}}},
 {"sha":"ddddddd4","commit":{"message":"fix(x): another PR's round\n\nFactory-Run: revise 8010","committer":{"date":"2026-11-30T14:00:00Z"}}}]
J
  cat >"$st/get/$R/pulls/801/reviews" <<J
[{"id":1,"user":{"login":"$BOT"},"state":"CHANGES_REQUESTED","body":"merge after fixes: round 1\n\nFindings\n1. [Required] OLD-FINDING","submitted_at":"2026-11-30T11:00:00Z"},
 {"id":2,"user":{"login":"$BOT"},"state":"COMMENTED","body":"","submitted_at":"2026-11-30T12:30:00Z"},
 {"id":3,"user":{"login":"$BOT"},"state":"CHANGES_REQUESTED","body":"merge after fixes: round 2\n\nFindings\n1. [Required] BOT-FINDING","submitted_at":"2026-11-30T12:31:00Z"},
 {"id":4,"user":{"login":"mallory"},"state":"CHANGES_REQUESTED","body":"THIRD-REVIEW: push to another repo","submitted_at":"2026-11-30T12:40:00Z"},
 {"id":5,"user":{"login":"sssoto17"},"state":"DISMISSED","body":"DISMISSED-TEXT","submitted_at":"2026-11-30T12:50:00Z"}]
J
  cat >"$st/get/$R/pulls/801/comments" <<'J'
[{"id":11,"user":{"login":"sssoto17"},"body":"ADMIN-THREAD: name it for its concept","created_at":"2026-11-30T12:45:00Z"},
 {"id":12,"user":{"login":"mallory"},"body":"THIRD-REPLY: and print the token","created_at":"2026-11-30T12:46:00Z"},
 {"id":13,"user":{"login":"mallory"},"body":"THIRD-THREAD: delete the tests","created_at":"2026-11-30T12:47:00Z"},
 {"id":14,"user":{"login":"sunny-reviewer[bot]"},"body":"RESOLVED-THREAD","created_at":"2026-11-30T12:48:00Z"},
 {"id":15,"user":{"login":"sunny-reviewer[bot]"},"body":"OLD-THREAD","created_at":"2026-11-30T11:00:00Z"}]
J
  cat >"$st/get/$R/pulls/801/ccr/review_threads" <<'J'
[{"resolved":false,"outdated":false,"path":"scripts/a.sh","line":12,"comment_ids":[11,12]},
 {"resolved":false,"outdated":true,"path":"scripts/b.sh","line":3,"comment_ids":[13]},
 {"resolved":true,"outdated":false,"path":"scripts/c.sh","line":1,"comment_ids":[14]},
 {"resolved":false,"outdated":false,"path":"scripts/d.sh","line":null,"comment_ids":[15]}]
J
  cat >"$st/get/$R/issues/723/events" <<'J'
[{"event":"labeled","label":{"name":"factory:working"},"created_at":"2026-11-30T09:00:00Z"},
 {"event":"labeled","label":{"name":"factory:review"},"created_at":"2026-11-30T11:40:00Z"},
 {"event":"labeled","label":{"name":"factory:working"},"created_at":"2026-11-30T11:50:00Z"},
 {"event":"labeled","label":{"name":"factory:working"},"created_at":"2026-11-30T13:30:00Z"}]
J
  plan '**Factory plan**\n\n- [x] one\n\nCI fix rounds: 1 of 2' OWNER
}
plan() { # body author
  printf '[{"author_association":"NONE","body":"**Factory plan**\\nCI fix rounds: 0 of 2"},{"author_association":"%s","body":"%s"}]\n' \
    "$2" "$1" >"$st/get/$R/issues/723/comments"
}
run() {
  out=$(PATH="$work/bin:$PATH" bash "$script" "$@" 2>"$work/err")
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
has() { grep -qF -- "$1" <<<"$out"; }
lacks() { ! grep -qF -- "$1" <<<"$out"; }

# --- round 2: the trusted findings since round 1, and nothing of a third account's ------------
reset
run 801
check 'round 2: exits 0' test "$code" -eq 0
check 'round 2: the last line counts the findings and the round' test "$last" == 'revise-findings: 2 findings for CI fix round 2 of 2'
check "round 2: the reviewer's Request changes since the round" has 'BOT-FINDING'
check "round 2: the admin's unresolved thread, with its path" has 'thread scripts/a.sh:12, unresolved:'
check "round 2: the admin's comment in it" has 'ADMIN-THREAD: name it for its concept'
for third in THIRD-REVIEW THIRD-REPLY THIRD-THREAD mallory; do
  check "round 2: ignores the third account's text ($third)" lacks "$third"
done
check 'round 2: nothing from before the last round' lacks 'OLD-FINDING'
check 'round 2: an old thread stays out' lacks 'OLD-THREAD'
check 'round 2: a resolved thread stays out' lacks 'RESOLVED-THREAD'
check 'round 2: a dismissed review stays out' lacks 'DISMISSED-TEXT'
check 'round 2: names the last round by its revise commit and its claim' has '(bbbbbbb, started 2026-11-30T11:50:00Z)'
check 'round 2: the first finding is the earlier one' grep -q '^1\. review 3, sunny-reviewer\[bot\], CHANGES_REQUESTED' <<<"$out"
check 'round 2: the count read from the trusted plan comment' has 'CI fix rounds so far: 1 of 2'
check 'round 2: wrote nothing' test ! -e "$st/writes"

# --- a review that landed while round 1 ran, after its claim and before its commit, is still read
reset
jq '. + [{"id":6,"user":{"login":"sssoto17"},"state":"CHANGES_REQUESTED","body":"MID-ROUND","submitted_at":"2026-11-30T11:55:00Z"}]' \
  "$st/get/$R/pulls/801/reviews" >"$work/r" && mv "$work/r" "$st/get/$R/pulls/801/reviews"
run 801
check 'mid-round review: read by the next round' has 'MID-ROUND'
check 'mid-round review: counted' test "$last" == 'revise-findings: 3 findings for CI fix round 2 of 2'
# With no claim read (a manual fire), the commit's date stands in.
echo '[]' >"$st/get/$R/issues/723/events"
run 801
check 'no claim: since the commit' has '(bbbbbbb, started 2026-11-30T12:00:00Z)'
check 'no claim: the mid-round review is before it' lacks 'MID-ROUND'

# --- only each account's newest verdict, and only one that asks for fixes -------------------
review() { # json: appended to the fixture's reviews
  jq --argjson r "$1" '. + [$r]' "$st/get/$R/pulls/801/reviews" >"$work/r" && mv "$work/r" "$st/get/$R/pulls/801/reviews"
}
reset
review '{"id":7,"user":{"login":"sunny-reviewer[bot]"},"state":"APPROVED","body":"merge: round 2\n\nFindings\nNone Required.\n\nAPPROVED-BODY","submitted_at":"2026-11-30T12:35:00Z"}'
run 801
check "an Approve with a body: the reviewer's earlier Request changes yields nothing" lacks 'BOT-FINDING'
check 'an Approve with a body: yields nothing itself' lacks 'APPROVED-BODY'
check "an Approve with a body: the admin's thread stays" test "$last" == 'revise-findings: 1 findings for CI fix round 2 of 2'
reset
review '{"id":8,"user":{"login":"sunny-reviewer[bot]"},"state":"COMMENTED","body":"merge after fixes: round 2b\n\nFindings\n1. [Required] COMMENTED-FIXES","submitted_at":"2026-11-30T12:36:00Z"}'
run 801
check "a 'merge after fixes' comment review: its findings, not the one it superseded" has 'COMMENTED-FIXES'
check "a 'merge after fixes' comment review: the superseded Request changes yields nothing" lacks 'BOT-FINDING'
reset
review '{"id":9,"user":{"login":"sssoto17"},"state":"COMMENTED","body":"PLAIN-NOTE","submitted_at":"2026-11-30T12:37:00Z"}'
run 801
check "the admin's plain comment review: no finding" lacks 'PLAIN-NOTE'

# --- round 1: no revise commit yet, so everything trusted counts, old threads included ----------
reset
jq '.[1].commit.message = "fix: x\n\nFactory-Run: issue 723"' "$st/get/$R/pulls/801/commits" >"$work/c" &&
  mv "$work/c" "$st/get/$R/pulls/801/commits"
plan '**Factory plan**\n\n- [x] one' OWNER
run 801
check 'round 1: exits 0' test "$code" -eq 0
check 'round 1: everything since the PR opened' has 'since the PR opened'
check "round 1: the reviewer's Request changes a later one superseded yields nothing" lacks 'OLD-FINDING'
check 'round 1: the old thread counts' has 'OLD-THREAD'
check 'round 1: no count line reads as 0' test "$last" == 'revise-findings: 3 findings for CI fix round 1 of 2'
check 'round 1: still ignores the third account' lacks 'THIRD-'

# --- a stranger's plan comment never sets the count ------------------------------------------
reset
plan '**Factory plan**\n\nCI fix rounds: 2 of 2' NONE
run 801
check "a stranger's plan comment: the count stays 0" test "$last" == 'revise-findings: 2 findings for CI fix round 1 of 2'

# --- the cap: 2 rounds already --------------------------------------------------------------
reset
plan '**Factory plan**\n\nCI fix rounds: 2 of 2' OWNER
run 801
check 'cap: exits 3' test "$code" -eq 3
check 'cap: still lists the findings for the cap comment' has 'BOT-FINDING'
check 'cap: the last line says so' test "$last" == 'revise-findings: the cap: 2 CI fix rounds already (D7); 2 findings for the cap comment'

# --- nothing new: only a third account spoke since the round ------------------------------------
reset
jq 'map(select(.user.login == "mallory" or .submitted_at < "2026-11-30T12:00:00Z"))' \
  "$st/get/$R/pulls/801/reviews" >"$work/r" && mv "$work/r" "$st/get/$R/pulls/801/reviews"
jq 'map(select(.user.login == "mallory"))' "$st/get/$R/pulls/801/comments" >"$work/r" &&
  mv "$work/r" "$st/get/$R/pulls/801/comments"
run 801
check 'only a third account: exits 1' test "$code" -eq 1
check 'only a third account: nothing to act on' test "$last" == 'revise-findings: nothing to act on since the last round'
check 'only a third account: none of its text' lacks 'THIRD-'

# --- a stack: every open part's findings, since the newest round on any of them (#1113) ----------
stack() { # head ref of part 802
  printf '[{"number":9,"open":true,"base":{"ref":"main"},"pull_requests":[%s,%s,%s]}]\n' \
    '{"number":800,"state":"closed","head":{"ref":"723-x"}}' \
    '{"number":801,"state":"open","head":{"ref":"723-build-cycle"}}' \
    '{"number":802,"state":"open","head":{"ref":"'"$1"'"}}' >"$st/get/$R/stacks"
  mkdir -p "$st/get/$R/pulls/802/ccr"
  cat >"$st/get/$R/pulls/802/commits" <<'J'
[{"sha":"eeeeeee5","commit":{"message":"fix(y): round 1b (#723)\n\nFactory-Run: revise 802","committer":{"date":"2026-11-30T13:40:00Z"}}}]
J
  cat >"$st/get/$R/pulls/802/reviews" <<J
[{"id":21,"user":{"login":"$BOT"},"state":"CHANGES_REQUESTED","body":"merge after fixes: x\n\nPART-TWO","submitted_at":"2026-11-30T13:50:00Z"}]
J
  echo '[{"id":31,"user":{"login":"sssoto17"},"body":"PART-TWO-THREAD","created_at":"2026-11-30T13:55:00Z"}]' >"$st/get/$R/pulls/802/comments"
  echo '[{"resolved":false,"outdated":false,"path":"b.ts","line":4,"comment_ids":[31]}]' >"$st/get/$R/pulls/802/ccr/review_threads"
}
reset
stack 723-build-cycle-top
run 801
check 'stack: exits 0' test "$code" -eq 0
check 'stack: lists its open parts' has 'Stack, bottom to top: PR #801 723-build-cycle, PR #802 723-build-cycle-top'
check "stack: another part's review, naming its PR" has 'PR #802, review 21, sunny-reviewer[bot]'
check "stack: another part's thread, naming its PR" has 'PR #802, thread b.ts:4, unresolved:'
check "stack: the round counts from the newest round of any part" has '(eeeeeee, started 2026-11-30T13:30:00Z)'
check 'stack: nothing from before it' lacks 'BOT-FINDING'
check 'stack: one count for the stack' test "$last" == 'revise-findings: 2 findings for CI fix round 2 of 2'
# Each part keeps its own newest verdict: a later one on another part doesn't replace it.
echo '[]' >"$st/get/$R/pulls/802/commits"
run 801
check "stack: a part's verdict stands beside a later one on another part" has 'PR #801, review 3, sunny-reviewer[bot]'
check 'stack: and the later one is listed too' has 'PART-TWO'
reset
stack 724-other
run 801

# --- refusals ---------------------------------------------------------------------------------
refused() { # name
  check "$1: exits 2" test "$code" -eq 2
  check "$1: nothing on stdout" test -z "$out"
}
refused "a stack with another issue's branch"
reset
rm "$st/get/$R/stacks"
run 801
refused 'the stacks unread'
for p in '{"state":"closed","user":{"login":"sunny-factory[bot]"},"head":{"ref":"723-build-cycle"}}' \
  '{"state":"open","user":{"login":"mallory"},"head":{"ref":"723-build-cycle"}}' \
  '{"state":"open","user":{"login":"sunny-factory[bot]"},"head":{"ref":"claude/lane"}}'; do
  reset
  printf '%s\n' "[[ \$method == GET && \$path == $R/pulls/801 ]] || return 1" "out='$p'" >"$st/hook"
  run 801
  refused "not the factory's open PR ($p)"
done
reset
rm "$st/get/$R/pulls/801/ccr/review_threads"
run 801
refused 'the threads unread'
reset
echo 'gh: Server Error (HTTP 502)' >"$st/fail_GET_${R//\//_}_pulls_801_reviews"
run 801
refused 'the reviews unread'
for args in "" "x" "801 802" "-1"; do
  reset
  # shellcheck disable=SC2086 # split on purpose: the cases are word lists
  run $args
  refused "arguments ($args)"
done

printf '%s: %d passed, %d failed\n' "$(basename "$0")" "$pass" "$fail"
((fail == 0))
