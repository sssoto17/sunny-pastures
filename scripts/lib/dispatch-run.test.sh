#!/usr/bin/env bash
# Tests for scripts/lib/dispatch-run.sh through the fake gh in scripts/lib/gh-fake.sh (POST
# dispatches, GET workflow runs): the dispatch is sent, this dispatch's run is found by its title,
# and an older run with the same title is never taken as its answer (#546). It never reaches GitHub.
# Run: bash scripts/lib/dispatch-run.test.sh (needs jq)
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
pass=0
fail=0
command -v jq >/dev/null || { echo "jq is not installed: install it to run these tests" >&2; exit 1; }
work=$(mktemp -d "${TMPDIR:-/tmp}/dispatch-run-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
cp "$here/gh-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH"
set -e
# shellcheck source=scripts/lib/dispatch-run.sh
. "$here/dispatch-run.sh"
set +e
P=repos/sssoto17/sunny-pastures
RUNS="$P/actions/workflows/pr-draft.yml/runs?event=repository_dispatch&per_page=30"
TITLE="pr-draft draft 7"

check() { # message expected actual
  if [[ $2 == "$3" ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  expected: %s\n  actual:   %s\n' "$1" "$2" "$3"
  fi
}
reset() {
  rm -rf "$work/gh"
  mkdir -p "$work/gh/pulls" "$work/gh/stacks" "$work/gh/runs"
  : >"$work/gh/no_workflow" # the dispatch starts nothing: each test places the runs itself
}
add_run() { # id status conclusion title
  jq -n --argjson id "$1" --arg s "$2" --arg c "$3" --arg t "$4" \
    '{id: $id, status: $s, conclusion: (if $c == "" then null else $c end), display_title: $t,
      workflow: "pr-draft", event: "repository_dispatch", html_url: "https://github.com/runs/\($id)"}' \
    >"$work/gh/runs/$1.json"
}
never() { return 1; }
tick_done() { [[ -n $DISPATCH_STATUS ]]; }

reset
add_run 8000 completed success "$TITLE"
dispatch_send "$RUNS" '{"event_type":"pr-draft"}'
check "the dispatch is sent" '{"event_type":"pr-draft"}' "$(cat "$work/gh/dispatches")"
check "the newest run before it is remembered" 8000 "$DISPATCH_BEFORE"
check "a stale run with this title is not this dispatch's answer" "" "$(dispatch_run_state "$RUNS" "$TITLE")"
dispatch_wait "$RUNS" "$TITLE" 0 0 tick_done
check "the wait times out rather than take the stale run" 2 "$?"
check "and reads no status from it" "" "$DISPATCH_STATUS$DISPATCH_URL"

add_run 8001 completed success "pr-draft ready 7"
check "a newer run with another title is not it either" "" "$(dispatch_run_state "$RUNS" "$TITLE")"

add_run 8002 in_progress "" "$TITLE"
add_run 8003 completed failure "$TITLE"
check "the first run after the dispatch is its answer" \
  "in_progress null https://github.com/runs/8002" "$(dispatch_run_state "$RUNS" "$TITLE")"
dispatch_wait "$RUNS" "$TITLE" 5 0 tick_done
check "a tick that sees the run ends the wait" 0 "$?"
check "the run's status, conclusion and link are kept" \
  "in_progress null https://github.com/runs/8002" "$DISPATCH_STATUS $DISPATCH_CONCLUSION $DISPATCH_URL"

reset
echo "gh: Forbidden (HTTP 403)" >"$work/gh/fail_GET_${P//\//_}_actions_workflows_pr-draft.yml_runs"
add_run 8000 completed success "$TITLE"
dispatch_send "$RUNS" '{}'
check "an unreadable runs list leaves no run to read" "" "$DISPATCH_BEFORE"
check "so no run is ever reported" "" "$(dispatch_run_state "$RUNS" "$TITLE")"

reset
dispatch_send "$RUNS" '{}' || true
rm -f "$work/gh/no_workflow"
echo "gh: Server Error (HTTP 500)" >"$work/gh/fail_POST_${P//\//_}_dispatches"
dispatch_send "$RUNS" '{}'
check "a refused dispatch returns failure" 1 "$?"

printf 'dispatch-run.test.sh: %s passed, %s failed\n' "$pass" "$fail"
((fail == 0))
