#!/usr/bin/env bash
# Turns lane PRs into drafts, or marks them ready for review, from local and cloud lanes alike
# (#358; ADR-0002, area 2, "Stacks"). For a PR the App opened it sends repository_dispatch
# `pr-draft`, and main's pr-draft workflow switches the PRs as sunny-factory[bot] with the App's
# token: the REST update endpoint has no draft field, the cloud proxy refuses GraphQL, and a ready
# mark made with GITHUB_TOKEN would start no CI. Then it waits until GitHub shows every PR in the
# asked state. A PR a person opened (open-pr.sh --as-admin, #385) the App can't switch (GitHub:
# "Resource not accessible by integration"), so this switches it itself, with the session's own
# credentials, through GraphQL (#739): an --as-admin run is the admin's, attended or local, since
# OPEN_PR_AS_ADMIN comes only from the admin's launch and the `ask` rule prompts. From a cloud
# session the proxy refuses that call, and the message names the `gh pr ready` that fixes it.
# scripts/stack.sh and scripts/open-pr.sh call it around the pushes and opens that would otherwise
# run CI twice a head.
# Tests: scripts/pr-draft.test.sh. Needs bash 4+, jq and an authenticated gh.
set -euo pipefail
shopt -s inherit_errexit

REPO=sssoto17/sunny-pastures
P=repos/$REPO
RUNS="$P/actions/workflows/pr-draft.yml/runs?event=repository_dispatch&per_page=30"
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/lib/dispatch-run.sh
. "$here/lib/dispatch-run.sh"
TIMEOUT=${PR_DRAFT_TIMEOUT:-120} POLL=${PR_DRAFT_POLL:-3}

usage() {
  cat >&2 <<'EOF'
usage: scripts/pr-draft.sh draft|ready <pr>...

  Turns each PR into a draft, or marks it ready for review, through the pr-draft workflow (as
  sunny-factory[bot]), and waits until GitHub shows it. A PR a person opened (--as-admin) is
  switched with your own credentials instead, never through the workflow. A PR already in that
  state is left out; with none left, nothing is sent. The workflow refuses a PR that isn't open or
  whose head isn't a lane branch, and then this prints the run's link.
  PR_DRAFT_TIMEOUT (seconds, default 120) bounds the wait.
Exit codes: 0 every PR is in the state; 1 a gh command, the run or the wait failed; 2 refused,
nothing sent.
EOF
}

die() { # code message
  printf 'pr-draft: %s\n' "$2" >&2
  exit "$1"
}

case ${1:-} in
  -h | --help) usage; exit 0 ;;
  draft) want=true ;;
  ready) want=false ;;
  *) usage; exit 2 ;;
esac
state=$1
shift
(($#)) || { usage; exit 2; }
prs=()
for n in "$@"; do
  [[ $n =~ ^[1-9][0-9]*$ ]] || die 2 "not a PR number: $n"
  [[ " ${prs[*]-} " == *" $n "* ]] || prs+=("$n")
done

draft_of() { gh api "$P/pulls/$1" --jq .draft; }
todo=() own=() own_ids=()
for n in "${prs[@]}"; do
  info=$(gh api "$P/pulls/$n" --jq '"\(.draft) \(.user.login) \(.node_id)"') || die 1 "can't read PR #$n"
  read -r d login id <<<"$info"
  [[ $d != "$want" ]] || continue
  if [[ $login == *'[bot]' ]]; then todo+=("$n"); else own+=("$n") own_ids+=("$id"); fi
done

# A person's PR, with the session's credentials: the query is fixed text, the node id a variable.
m=markPullRequestReadyForReview fix=""
[[ $state == ready ]] || m=convertPullRequestToDraft fix=" --undo"
own_failed=0 own_done=()
for i in "${!own[@]}"; do
  if gh api -X POST graphql -f query="mutation(\$id: ID!) { $m(input: {pullRequestId: \$id}) { pullRequest { number } } }" \
    -f id="${own_ids[i]}" --silent; then
    own_done+=("${own[i]}")
  else
    own_failed=1
    printf 'pr-draft: GitHub refused to mark #%s %s with your credentials (a cloud session cannot reach GraphQL): run gh pr ready %s%s\n' \
      "${own[i]}" "$state" "${own[i]}" "$fix" >&2
  fi
done
((${#own_done[@]} == 0)) || echo "pr-draft: $(printf '#%s ' "${own_done[@]}")$state, with your own credentials" >&2
((${#todo[@]})) || exit "$own_failed"
list=$(IFS=,; echo "${todo[*]}")

dispatch_send "$RUNS" "$(jq -nc --arg state "$state" --arg prs "$list" \
  '{event_type: "pr-draft", client_payload: {state: $state, prs: $prs}}')" ||
  die 1 "the dispatch failed"
echo "pr-draft: asked the pr-draft workflow to mark $(printf '#%s ' "${todo[@]}")$state" >&2

left=()
pr_draft_tick() { # 0 once every PR shows in the asked state
  left=()
  for n in "${todo[@]}"; do
    d=$(draft_of "$n") || d="" # one failed read doesn't end the wait
    [[ $d == "$want" ]] || left+=("$n")
  done
  ((${#left[@]})) || return 0
  if [[ $DISPATCH_STATUS == completed && $DISPATCH_CONCLUSION != success ]]; then
    die 1 "the pr-draft run failed ($DISPATCH_CONCLUSION), and says why: $DISPATCH_URL"
  fi
  return 1
}
dispatch_wait "$RUNS" "pr-draft $state $list" "$TIMEOUT" "$POLL" pr_draft_tick ||
  die 1 "after $TIMEOUT s GitHub doesn't show $(printf '#%s ' "${left[@]}")as $state${DISPATCH_URL:+; the run: $DISPATCH_URL}"
echo "pr-draft: $(printf '#%s ' "${todo[@]}")$state" >&2
((own_failed == 0)) # a person's PR it couldn't switch fails the call
