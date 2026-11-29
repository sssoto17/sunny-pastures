# shellcheck shell=bash
# Dispatch a workflow and wait for this dispatch's run (#546), sourced by open-pr.sh and pr-draft.sh.
# The race guard is the subtle part and lives here once: the newest run id is read before the
# POST, and only a run with a higher id and this dispatch's display_title is ever taken as its
# answer, so an older run with the same title (a retry, a stale run) is never read as this one's.
# Callers set P (repos/<owner>/<repo>), bring bash 4.4+ and set -euo pipefail, and have gh and jq;
# nothing here exits. Results land in DISPATCH_BEFORE, DISPATCH_STATUS, DISPATCH_CONCLUSION and
# DISPATCH_URL (a run not seen yet leaves them empty). DISPATCH_BEFORE stays empty when the runs
# list is unreadable: the run is then never read, and the caller's own check has to answer.
# Tests: scripts/lib/dispatch-run.test.sh, scripts/open-pr.test.sh, scripts/pr-draft.test.sh.

export DISPATCH_BEFORE="" DISPATCH_STATUS="" DISPATCH_CONCLUSION="" DISPATCH_URL="" # read by the callers

dispatch_send() { # runs-url payload-json -> 0 once sent; reads the newest run id first
  DISPATCH_BEFORE=$(gh api "$1" --jq '[.workflow_runs[].id] | max // 0' 2>/dev/null) || DISPATCH_BEFORE=""
  gh api -X POST "$P/dispatches" --input - --silent <<<"$2"
}

dispatch_run_state() { # runs-url title -> "<status> <conclusion> <url>" of this dispatch's run, or nothing
  [[ -n $DISPATCH_BEFORE ]] || return 0
  gh api "$1" 2>/dev/null | jq -r --argjson before "$DISPATCH_BEFORE" --arg t "$2" '
    [.workflow_runs[] | select(.id > $before and .display_title == $t)] | min_by(.id)
    | select(. != null) | "\(.status) \(.conclusion) \(.html_url)"' || true
}

# runs-url title timeout poll tick-command: each round reads the run into DISPATCH_STATUS,
# DISPATCH_CONCLUSION and DISPATCH_URL, then runs the tick command, which returns 0 to end the wait
# and 1 to go on (it may exit the script itself). Returns 0 when a tick ended it, 2 on the timeout.
dispatch_wait() {
  local runs=$1 title=$2 timeout=$3 poll=$4 tick=$5 start=$SECONDS
  while :; do
    DISPATCH_STATUS="" DISPATCH_CONCLUSION="" DISPATCH_URL=""
    read -r DISPATCH_STATUS DISPATCH_CONCLUSION DISPATCH_URL <<<"$(dispatch_run_state "$runs" "$title")" || true
    if "$tick"; then return 0; fi
    ((SECONDS - start < timeout)) || return 2
    sleep "$poll"
  done
}
