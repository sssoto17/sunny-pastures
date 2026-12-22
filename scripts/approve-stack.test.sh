#!/usr/bin/env bash
# Tests for approve-stack.sh through its command line, with the fake gh in scripts/lib/gh-rest-fake.sh
# and a pseudo-terminal from util-linux `script`, since it answers only to one. It never reaches
# GitHub. Run: bash scripts/approve-stack.test.sh (needs jq, node and script)
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/approve-stack.sh"
pass=0 fail=0
for c in jq node script; do
  command -v "$c" >/dev/null || { echo "$c is not installed: install it to run these tests" >&2; exit 1; }
done
export APPROVE_STACK_POLL=0

work=$(mktemp -d "${TMPDIR:-/tmp}/approve-stack-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
cp "$(dirname "$script")/lib/gh-rest-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
st=$work/gh P=repos/sssoto17/sunny-pastures

# The PRs live in prs/<n>.json, as `pulls/<n>` can't be both a file and a folder under get/. A
# DELETE of the label answers as main's guard does: a new status, success or (rearm_<n>) a failure.
reset() { # stack-json
  rm -rf "$st"
  mkdir -p "$st/get/$P" "$st/prs"
  echo '{"login": "sssoto17"}' >"$st/get/user"
  echo "$1" >"$st/get/$P/stacks"
  cat >"$st/hook" <<'HOOK'
rel=${path#repos/sssoto17/sunny-pastures/}
n=$(cut -d/ -f2 <<<"$rel")
case "$method $rel" in
  "GET pulls/"*/reviews) out=$(jq .reviews "$st/prs/$n.json") ;;
  "GET pulls/"*)
    # moves_<n>: the head moves after the first read, the one that listed the PR
    [[ -f $st/moves_$n && -f $st/seen_$n ]] && jq '.head.sha = "moved"' "$st/prs/$n.json" >"$st/t" && mv "$st/t" "$st/prs/$n.json"
    [[ $silent == 1 ]] || touch "$st/seen_$n"
    out=$(cat "$st/prs/$n.json") ;;
  "GET commits/"*/check-runs) out=$(cat "$st/checks_$n" 2>/dev/null || echo '{"check_runs": []}') ;;
  "GET commits/"*/status) out=$(cat "$st/status_$n") ;;
  "DELETE issues/"*/labels/review%3Aadmin)
    echo "$n" >>"$st/removed"
    [[ ! -f $st/silent_guard ]] || { out='[]'; return 0; }
    s=success; [[ ! -f $st/rearm_$n ]] || s=failure
    jq --arg s "$s" '.statuses = [{id: 900, context: "guard / code-owned", state: $s, description: "the verdict"}]' \
      "$st/status_sha$n" >"$st/t" && mv "$st/t" "$st/status_sha$n"
    out='[]' ;;
  *) return 1 ;;
esac
HOOK
}
pr() { # n verdict held [jq edit]
  jq -n --argjson n "$1" --arg v "$2" --argjson held "$3" '{number: $n, state: "open", draft: false, title: "PR \($n)",
    html_url: "https://github.com/x/pull/\($n)", body: "Closes #1", head: {sha: "sha\($n)"}, mergeable_state: "blocked",
    labels: (if $held then [{name: "area:ui"}, {name: "review:admin"}] else [{name: "area:ui"}] end),
    reviews: [{user: {login: "someone"}, state: "APPROVED"}, {user: {login: "sunny-reviewer[bot]"}, state: $v}]} | '"${4:-.}" >"$st/prs/$1.json"
  echo '{"statuses": [{"id": 5, "context": "guard / code-owned", "state": "failure", "description": "held"},
    {"id": 7, "context": "other", "state": "success"}]}' >"$st/status_sha$1"
}
# The session variables are dropped for the script under test only, which talks to the fake gh; a
# refusal case puts its own back through $with.
with=()
mkfifo "$work/in" && exec 3<>"$work/in" # held open: at end of input `script` waits a second
run() { # answer args... -> code, out (stdout and stderr, as the terminal shows them)
  local answer=$1
  shift
  printf '%s\n' "$answer" >&3
  out=$(env -u CLAUDECODE -u CLAUDE_CODE_REMOTE -u AI_AGENT -u GITHUB_ACTIONS \
    PATH="$work/bin:$PATH" ${with[@]+"${with[@]}"} script -qec "bash '$script' $*" /dev/null <&3 | tr -d '\r'; exit "${PIPESTATUS[0]}")
  code=$?
  while read -r -t 0.01 -u 3; do :; done # an answer no question read
}
removed() { sort "$st/removed" 2>/dev/null | paste -sd' '; }

expect() { # name code removed substring...
  local name=$1 want=$2 gone=$3 s ok=1
  shift 3
  [[ $code == "$want" && $(removed) == "$gone" ]] || ok=0
  for s in "$@"; do [[ $out == *"$s"* ]] || { ok=0; echo "missing: $s"; }; done
  if ((ok)); then pass=$((pass + 1)); else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  exit: %s (want %s); removed: %s (want %s)\n%s\n' "$name" "$code" "$want" "$(removed)" "$gone" "$out"
  fi
}
lacks() { if [[ $out != *"$2"* ]]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL: $1: has $2"; fi; }

STACK='[{"number": 9, "open": true, "base": {"ref": "main"}, "pull_requests": [{"number": 40, "state": "closed"},
  {"number": 41, "state": "open"}, {"number": 42, "state": "open"}, {"number": 43, "state": "open"}]}]'

# --- refusals: nothing is read or removed --------------------------------------------------------
reset "$STACK"
for v in CLAUDECODE=1 CLAUDE_CODE_REMOTE=true AI_AGENT=x GITHUB_ACTIONS=true; do
  with=("$v")
  run y 41
  expect "refuses $v" 2 "" "${v%%=*} is set" "only the admin signs off"
done
with=()
out=$(env -u CLAUDECODE -u CLAUDE_CODE_REMOTE -u AI_AGENT -u GITHUB_ACTIONS PATH="$work/bin:$PATH" bash "$script" 41 2>&1 <<<y)
code=$?
expect "refuses without a terminal" 2 "" "no terminal"
out=$(cat "$st/calls" 2>/dev/null)
lacks "no gh call before the refusals" "api"
run y nope
expect "refuses a PR that isn't a number" 2 "" "not a PR number"
echo '{"login": "sunny-factory[bot]"}' >"$st/get/user"
run y 41
expect "refuses another account" 2 "" "only sssoto17's removal"

# --- a stack: one yes signs off every held, approved part ----------------------------------------
three() {
  reset "$STACK"
  pr 41 APPROVED true '.body = "## Decisions to approve\n\n1. The colour\u001b[2J\n\n## Concerns\n\nNone at all"'
  pr 42 APPROVED false
  pr 43 APPROVED true
}
three
echo '{"check_runs": [{"id": 1, "name": "ci / test", "status": "completed", "conclusion": "failure"},
  {"id": 2, "name": "ci / lint", "status": "completed", "conclusion": "success"},
  {"id": 3, "name": "guard / code-owned", "status": "completed", "conclusion": "failure"}]}' >"$st/checks_sha43"
run y 42
expect "signs off the held parts" 0 "41 43" "1/3 #41 PR 41" "https://github.com/x/pull/41" "1. The colour[2J" \
  "no review:admin: nothing to sign off" "1 passing, failing: ci / test" "Sign off #41 #43?" "#41 signed off" "#43 signed off"
lacks "the other sections stay out" "None at all"
lacks "the merged part stays out" "#40"
lacks "no escape sequence from a body" $'\e'
three
run n 42
expect "a no removes nothing" 2 "" "nothing removed"
three
run "" 42
expect "Enter is a no" 2 "" "nothing removed"

# --- skipped parts -----------------------------------------------------------------------------
three
pr 41 DISMISSED true
pr 42 APPROVED true '.draft = true'
run y 41
expect "skips an unapproved part and a draft" 1 "43" "hasn't approved it" "SKIPPED: a draft" "still held: #41 #42"
three
pr 41 CHANGES_REQUESTED true
pr 43 CHANGES_REQUESTED true
run y 41
expect "asks nothing with no part ready" 1 "" "nothing to sign off yet"
three
touch "$st/moves_41"
run y 43
expect "skips a part that moved after it was listed" 1 "43" "#41 changed after it was listed" "still held: #41"

# --- the guard's answer ---------------------------------------------------------------------------
three
touch "$st/rearm_43"
run y 41
expect "says when the guard puts the label back" 1 "41 43" "#41 signed off" "#43: guard / code-owned still holds it: the verdict"
three
touch "$st/silent_guard"
with=(APPROVE_STACK_TIMEOUT=0)
run y 41
with=()
expect "the hold from before isn't an answer; the wait ends" 1 "41 43" "hasn't answered on #41 #43"
three
echo "HTTP 403" >"$st/fail_DELETE_${P//\//_}_issues_41_labels_review%3Aadmin"
run y 41
expect "a refused removal doesn't stop the rest" 1 "43" "refused to remove" "#43 signed off" "still held: #41"

# --- a PR outside a stack ---------------------------------------------------------------------------
reset '[]'
pr 50 APPROVED true '.mergeable_state = "dirty"'
run y 50
expect "signs off a single PR, and names a conflict" 0 "50" "1/1 #50" "CONFLICTS with its base" "#50 signed off"
pr 50 APPROVED false
rm "$st/removed"
run y 50
expect "nothing held is a pass" 0 "" "nothing to sign off"
pr 50 APPROVED true '.state = "closed"'
run y 50
expect "refuses a closed PR" 2 "" "isn't open"

echo "approve-stack: $pass passed, $fail failed"
((fail == 0))
