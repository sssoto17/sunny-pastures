#!/usr/bin/env bash
# A test helper, never run outside a suite: a fake `gh` for scripts/stack.test.sh,
# scripts/open-pr.test.sh, scripts/release-pr.test.sh and scripts/factory/finish-stack.test.sh. A
# suite copies it to $work/bin/gh and
# puts that first on PATH. It answers `gh api` over REST the way GitHub returns it, from JSON files, and never reaches GitHub.
#
# State under $work/gh (this file's folder/../gh): pulls/<n>.json, stacks/<n>.json, runs/<id>.json,
# next (the next number: PRs and stacks share it, as on GitHub), labels (the labels that exist,
# one per line) and calls (each call's arguments, one per line, then "--"). A file
# fail_<METHOD>_<endpoint with / as _> fails that call with its text; fail_app_<…> fails it only
# for the App's token, inside a simulated workflow run. --jq runs through jq. reviews_<n>.json and
# checks_<sha>.json are canned reviews and check runs, comments_<n>.json a PR's comments (one
# page; posted_<n> holds what was posted there), rules_main.json main's branch rules (none by
# default). The remote is $work/remote.git.
# A PR's head.sha and base.sha are its branches' heads on the remote, as GitHub shows them once it
# has seen a push; stale_heads keeps the shas from when the PR opened (GitHub lagging behind).
# POST graphql runs the two draft mutations on the PR whose node_id (PR_<n>) it names. A session's
# GraphQL is refused as the cloud proxy refuses it, unless session_graphql exists (a local session,
# the admin's own credentials); the App's mark on a PR a person opened is refused as GitHub refused
# it on #736 and #737 (#739). A PR in pulls/ without a user counts as the App's.
#
# POST dispatches stands in for the workflows: open-pr runs the real .github/scripts/open-pr.sh
# ($FAKE_WORKFLOW_SCRIPT) and pr-draft the real pr-draft.sh beside it, each with the payload as its
# environment, as sunny-factory[bot], and records the run under runs/, newest id highest.
# events logs, in order, "opened <n> draft=<bool>", each pr-draft request "<state> <prs>" and each
# mutation "marked <n> draft|ready". no_workflow makes the event start nothing; run_pending leaves
# the run in progress.
# The draft-gated workflows (#460, #809: those under .github/workflows beside $FAKE_WORKFLOW_SCRIPT
# that run draft-gate.sh) get a `pull_request` run each, under pr_runs/, when a PR opens and when it
# is marked ready. A run is queued until it is read: GET actions/runs for its head starts it, and
# its gate then reads the PR's live draft state into .gate_draft, as the real gate job does when it
# starts. runs_hold keeps them queued.
st=$(cd "$(dirname "$0")/../gh" && pwd)
for a in "$@"; do printf '%s\n' "$a"; done >>"$st/calls"
printf -- '--\n' >>"$st/calls"
[[ $1 == api ]] || { echo "fake: unexpected gh call: $*" >&2; exit 99; }
shift
method="" endpoint="" filter="" input='{}' silent=0
while (($#)); do
  case $1 in
    -X | --method) method=$2; shift 2 ;;
    --jq | -q) filter=$2; shift 2 ;;
    --silent) silent=1; shift ;;
    --paginate) shift ;; # every answer here is one page
    --input) [[ $2 == - ]] || { echo "fake: --input takes - only" >&2; exit 98; }; input=$(cat); : "${method:=POST}"; shift 2 ;;
    -f | -F) # key=value into the JSON body; -F types a number; key[] appends to an array
      : "${method:=POST}" # as gh does, unless -X says otherwise
      k=${2%%=*} v=${2#*=}
      if [[ $1 == -F && $v =~ ^[0-9]+$ ]]; then jv=$v; else jv=$(jq -n --arg v "$v" '$v'); fi
      if [[ $k == *'[]' ]]; then
        input=$(jq --argjson v "$jv" --arg k "${k%'[]'}" '.[$k] += [$v]' <<<"$input")
      else
        input=$(jq --argjson v "$jv" --arg k "$k" '.[$k] = $v' <<<"$input")
      fi
      shift 2 ;;
    -*) echo "fake: unexpected flag $1" >&2; exit 98 ;;
    *) endpoint=$1; shift ;;
  esac
done
: "${method:=GET}"
path=${endpoint%%\?*} query=""
[[ $endpoint == *\?* ]] && query=${endpoint#*\?}
key=${method}_${path//\//_}
if [[ -f $st/fail_$key ]]; then cat "$st/fail_$key" >&2; exit 1; fi
if [[ -n ${FAKE_APP:-} && -f $st/fail_app_$key ]]; then cat "$st/fail_app_$key" >&2; exit 1; fi
P=repos/sssoto17/sunny-pastures
remote=$st/../remote.git
next() { local n; n=$(cat "$st/next"); echo $((n + 1)) >"$st/next"; echo "$n"; }
pr() { # n -> the PR, its shas live from the remote unless stale_heads
  local j h b
  j=$(cat "$st/pulls/$1.json")
  [[ -f $st/stale_heads ]] && { printf '%s\n' "$j"; return; }
  h=$(git --git-dir="$remote" rev-parse -q --verify "refs/heads/$(jq -r .head.ref <<<"$j")") || h=""
  b=$(git --git-dir="$remote" rev-parse -q --verify "refs/heads/$(jq -r .base.ref <<<"$j")") || b=""
  jq --arg h "$h" --arg b "$b" '(if $h != "" then .head.sha = $h else . end)
    | (if $b != "" then .base.sha = $b else . end)' <<<"$j"
}
stack_json() { # n -> the stack as GET stacks/<n> returns it, parts in order
  local s; s=$(cat "$st/stacks/$1.json")
  jq --slurpfile prs <(for n in $(jq -r '.prs[]' <<<"$s"); do pr "$n"; done) \
    '{number, base: {ref: .base}, open, pull_requests: [$prs[] | {number, state, merged_at,
      head: {ref: .head.ref, sha: .head.sha}, base: {ref: .base.ref}}]}' <<<"$s"
}
workflow() { # name payload -> runs its step script as the App and records the run
  local id status=completed conclusion=success script fields title
  case $1 in
    open-pr) script=$FAKE_WORKFLOW_SCRIPT fields="branch base title body labels ready"
      title="open-pr $(jq -r .branch <<<"$2")" ;;
    pr-draft) script=${FAKE_WORKFLOW_SCRIPT%/*}/pr-draft.sh fields="state prs"
      title="pr-draft $(jq -r '"\(.state) \(.prs)"' <<<"$2")"
      echo "${title#pr-draft }" >>"$st/events" ;;
  esac
  id=$(($(cat "$st/run_next" 2>/dev/null || echo 9000) + 1))
  echo "$id" >"$st/run_next"
  if [[ ! -f $st/run_pending ]]; then
    (
      export FAKE_APP=1 FAKE_LOGIN='sunny-factory[bot]' GITHUB_REPOSITORY=sssoto17/sunny-pastures
      export GITHUB_OUTPUT=$st/run_$id.output GITHUB_STEP_SUMMARY=$st/run_$id.summary
      for f in $fields; do
        export "${f^^}=$(jq -r --arg f "$f" '.[$f] // ""' <<<"$2")"
      done
      bash "$script"
    ) >"$st/run_$id.log" 2>&1 || conclusion=failure
  else
    status=in_progress conclusion=""
  fi
  jq -n --argjson id "$id" --arg s "$status" --arg c "$conclusion" --arg t "$title" --arg w "$1" \
    '{id: $id, status: $s, conclusion: (if $c == "" then null else $c end), display_title: $t,
      workflow: $w, event: "repository_dispatch", html_url: "https://github.com/runs/\($id)"}' \
    >"$st/runs/$id.json"
}
gated() { # the draft-gated workflows' file names
  local d=${FAKE_WORKFLOW_SCRIPT:-}
  [[ -n $d ]] || return 0
  d=${d%/scripts/*}/workflows
  [[ -d $d ]] && (cd "$d" && grep -l 'draft-gate.sh' -- *.yml)
  return 0
}
pr_event() { # action n -> queues one run per gated workflow on the PR's head
  local w id sha
  sha=$(pr "$2" | jq -r .head.sha)
  mkdir -p "$st/pr_runs"
  for w in $(gated); do
    id=$(($(cat "$st/pr_run_next" 2>/dev/null || echo 7000) + 1))
    echo "$id" >"$st/pr_run_next"
    jq -n --argjson id "$id" --arg w "$w" --arg a "$1" --argjson n "$2" --arg sha "$sha" \
      '{id: $id, path: ".github/workflows/\($w)", event: "pull_request", action: $a, pr: $n,
        head_sha: $sha, status: "queued", conclusion: null}' >"$st/pr_runs/$id.json"
  done
}
start_runs() { # sha -> starts its queued runs, each gate reading its PR's live draft state
  local f d
  [[ ! -f $st/runs_hold ]] || return 0
  for f in "$st"/pr_runs/*.json; do
    [[ -f $f && $(jq -r '"\(.head_sha) \(.status)"' "$f") == "$1 queued" ]] || continue
    d=$(jq .draft "$st/pulls/$(jq .pr "$f").json")
    jq --argjson d "$d" '.status = "completed" | .conclusion = "success" | .gate_draft = $d' "$f" >"$st/tmp" &&
      mv "$st/tmp" "$f"
  done
}
out=""
case "$method $path" in
  "GET $P/pulls")
    head=$(sed -n 's/.*head=[^:]*:\([^&]*\).*/\1/p' <<<"$query")
    out=$(for f in "$st"/pulls/*.json; do [[ -f $f ]] && cat "$f"; done |
      jq -s --arg h "$head" '[.[] | select(.state == "open" and .head.ref == $h)]') ;;
  "POST $P/pulls")
    n=$(next)
    sha=$(git --git-dir="$remote" rev-parse "refs/heads/$(jq -r .head <<<"$input")" 2>/dev/null || echo unknown)
    jq --argjson n "$n" --arg sha "$sha" --arg login "${FAKE_LOGIN:-sssoto17}" '{number: $n, state: "open",
      merged_at: null, title, body, draft: (.draft // false), node_id: "PR_\($n)",
      user: {login: $login}, head: {ref: .head, sha: $sha, repo: {full_name: "sssoto17/sunny-pastures"}},
      base: {ref: .base}}' \
      <<<"$input" >"$st/pulls/$n.json"
    echo "opened $n draft=$(jq .draft "$st/pulls/$n.json")" >>"$st/events"
    pr_event opened "$n"
    out=$(pr "$n") ;;
  "GET $P/pulls/"*/reviews)
    n=${path#"$P"/pulls/}; n=${n%/reviews}
    out=$(cat "$st/reviews_$n.json" 2>/dev/null || echo '[]') ;;
  "GET $P/pulls/"*)
    n=${path#"$P"/pulls/}
    [[ -f $st/pulls/$n.json ]] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    out=$(pr "$n") ;;
  "GET $P/branches/"*)
    b=${path#"$P"/branches/}
    sha=$(git --git-dir="$remote" rev-parse -q --verify "refs/heads/$b") ||
      { echo "gh: Branch not found (HTTP 404)" >&2; exit 1; }
    out=$(jq -n --arg b "$b" --arg sha "$sha" '{name: $b, commit: {sha: $sha}}') ;;
  "GET $P/labels/"*)
    l=${path#"$P"/labels/}
    grep -qxF -- "$l" "$st/labels" 2>/dev/null || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    out=$(jq -n --arg l "$l" '{name: $l}') ;;
  "GET $P/rules/branches/main")
    out=$(cat "$st/rules_main.json" 2>/dev/null || echo '[]') ;;
  "GET $P/commits/"*/check-runs)
    sha=${path#"$P"/commits/}; sha=${sha%/check-runs}
    out=$(cat "$st/checks_$sha.json" 2>/dev/null || echo '{"total_count":0,"check_runs":[]}') ;;
  "GET $P/issues/"*/comments)
    n=${path#"$P"/issues/}; n=${n%/comments}
    out=$(cat "$st/comments_$n.json" 2>/dev/null || echo '[]') ;;
  "POST $P/issues/"*/comments)
    n=${path#"$P"/issues/}; n=${n%/comments}
    jq -r .body <<<"$input" >>"$st/posted_$n"
    out='{}' ;;
  "POST $P/issues/"*/labels)
    out='[]' ;;
  "POST $P/stacks")
    prs=$(jq -c .pull_requests <<<"$input")
    (($(jq length <<<"$prs") >= 2)) || { echo "gh: 2 items required (HTTP 422)" >&2; exit 1; }
    base=$(jq -r ".base.ref" "$st/pulls/$(jq '.[0]' <<<"$prs").json")
    n=$(next)
    jq -n --argjson n "$n" --argjson prs "$prs" --arg base "$base" \
      '{number: $n, base: $base, open: true, prs: $prs}' >"$st/stacks/$n.json"
    out=$(stack_json "$n") ;;
  "POST $P/stacks/"*/add)
    n=${path#"$P"/stacks/}; n=${n%/add}
    jq --argjson add "$(jq -c .pull_requests <<<"$input")" '.prs += $add' "$st/stacks/$n.json" >"$st/tmp" &&
      mv "$st/tmp" "$st/stacks/$n.json"
    out=$(stack_json "$n") ;;
  "GET $P/stacks") # every stack on one page; a later page is empty. A PR never carries `stack`:
    # GitHub stopped serving it (#1167), so only this list says which stack a PR is in.
    if [[ $query == *page=* && ! $query =~ (^|&)page=1(&|$) ]]; then out='[]'; else
      out=$(for f in "$st"/stacks/*.json; do [[ -f $f ]] && stack_json "$(basename "$f" .json)"; done | jq -s 'sort_by(.number)')
    fi ;;
  "GET $P/stacks/"*)
    n=${path#"$P"/stacks/}
    [[ -f $st/stacks/$n.json ]] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    out=$(stack_json "$n") ;;
  "POST $P/dispatches")
    jq -c . <<<"$input" >>"$st/dispatches"
    ev=$(jq -r .event_type <<<"$input")
    [[ ($ev == open-pr || $ev == pr-draft) && ! -f $st/no_workflow ]] &&
      workflow "$ev" "$(jq -c .client_payload <<<"$input")"
    silent=1 ;;
  "GET $P/actions/runs")
    sha=$(sed -n 's/.*head_sha=\([^&]*\).*/\1/p' <<<"$query")
    start_runs "$sha"
    out=$(for f in "$st"/pr_runs/*.json; do [[ -f $f ]] && cat "$f"; done |
      jq -s --arg sha "$sha" '[.[] | select(.head_sha == $sha)]
        | {total_count: length, workflow_runs: (sort_by(.id) | reverse)}') ;;
  "GET $P/actions/workflows/"*.yml/runs)
    w=${path#"$P"/actions/workflows/}; w=${w%.yml/runs}
    out=$(for f in "$st"/runs/*.json; do [[ -f $f ]] && cat "$f"; done |
      jq -s --arg w "$w" '[.[] | select((.workflow // "open-pr") == $w)]
        | {total_count: length, workflow_runs: (sort_by(.id) | reverse)}') ;;
  "POST graphql")
    m=$(jq -r .query <<<"$input" | grep -oE 'convertPullRequestToDraft|markPullRequestReadyForReview')
    n=$(jq -r .id <<<"$input"); n=${n#PR_}
    # the cloud proxy refuses a session's GraphQL: only a simulated workflow run gets this far
    [[ -n ${FAKE_APP:-} || -f $st/session_graphql ]] ||
      { echo "gh: GraphQL is not available from Claude Code sessions (HTTP 403)" >&2; exit 1; }
    [[ -n $m && -f $st/pulls/$n.json ]] || { echo "gh: Could not resolve to a node (HTTP 200)" >&2; exit 1; }
    [[ -z ${FAKE_APP:-} || $(jq -r '.user.login // "sunny-factory[bot]"' "$st/pulls/$n.json") == *'[bot]' ]] ||
      { echo "gh: Resource not accessible by integration" >&2; exit 1; }
    d=$([[ $m == convertPullRequestToDraft ]] && echo true || echo false)
    jq --argjson d "$d" '.draft = $d' "$st/pulls/$n.json" >"$st/tmp" && mv "$st/tmp" "$st/pulls/$n.json"
    echo "marked $n $([[ $d == true ]] && echo draft || echo ready)" >>"$st/events"
    [[ $d == true ]] || pr_event ready_for_review "$n"
    out=$(jq -n --arg m "$m" --argjson n "$n" --argjson d "$d" '{data: {($m): {pullRequest: {number: $n, isDraft: $d}}}}') ;;
  *) echo "fake: unexpected endpoint $method $endpoint" >&2; exit 97 ;;
esac
((silent)) && exit 0
if [[ -n $filter ]]; then jq -r "$filter" <<<"$out"; else printf '%s\n' "$out"; fi
