#!/usr/bin/env bash
# Reads what the sweep (#108) decides on, into SWEEP_DIR, for .github/scripts/factory-sweep.mjs,
# with the read-only GITHUB_TOKEN:
# - issues.json: every issue, open or closed, carrying a factory:* label (ready, working, review,
#   failed; #619), one read per label, with its state, author's standing and labels (issues: read).
#   Each open one carrying factory:ready gets `blocked_by`, the numbers of its open native blockers
#   (`GET …/issues/{n}/dependencies/blocked_by`), one read each; each open one carrying
#   factory:working or factory:review gets `working_since`, when it was last labelled
#   factory:working (`GET …/issues/{n}/events`: the routine's claim, the serial rule and the PR
#   runs' loop guard, #710), null if never;
# - done.json: sweep.yml's newest 30 repository_dispatch runs, `{created_at}` each: when the
#   routine's factory-done arrived (#710; actions: read);
# - pulls.json and refs.json: the open PRs (head branch and SHA, author, drafts included) and every
#   branch, for the open-PR cap, the duplicate guard and the reconcile (pull-requests: read,
#   contents: read);
# - closed.json: the newest 100 closed PRs opened by sunny-factory[bot], with merged_at, so the
#   reconcile can tell a factory:review issue whose PR closed unmerged (pull-requests: read);
# - for the PR runs (#588, #710) and the open-PR cap (#657; pull-requests: read): of each open PR
#   by sunny-factory[bot] (lanes open theirs as the App too, #336), commits/<n>.json, every commit
#   on every page, each `{sha, commit: {message, author: {email}, committer: {email, date}}}`;
#   the sweep tells the factory's own from them (factory-rules.mjs classifyCommits, #781). Each
#   gets `mergeable` (`GET …/pulls/{n}`, a null read again), and reviews.json holds their reviews
#   by sunny-reviewer[bot] and the admin (`reviewers`, factory-rules.mjs HANDOFF_REVIEWERS; #711),
#   each with its PR's number;
# - conflicts.json: the open stacks on main that conflict with it, with the part and the files
#   (stack-conflicts.mjs `find`; ADR-0012, section 9), whoever opened them: `mergeable` compares a
#   part with the one below, so it misses a conflict above the lowest part. The one read that may
#   fail: without it the list is empty, so no stack gets a conflict run or a comment this sweep;
# - items.json: the board's issue items with Priority, Week and Size (D9, #710), in the order the
#   REST Projects API lists them, through scripts/lib/project-rest.sh with BOARD_PROJECT_TOKEN in
#   PROJECT_GH_TOKEN, used on the Project's calls only. Status, Mode and Track aren't read (#619).
# The kill switch comes first: with FACTORY_ENABLED anything but `true` it reads nothing. A failed
# read fails the step (but conflicts.json, above): the sweep never decides on part of the data. REST only; no token is printed.
#
# Env: FACTORY_ENABLED, GH_TOKEN, PROJECT_GH_TOKEN, GITHUB_REPOSITORY, SWEEP_DIR,
# SWEEP_MERGEABLE_WAIT (seconds between reads of a null mergeable, default 3; the tests set 0).
# Tests: .github/scripts/tests/factory-sweep.test.mjs ("factory-sweep-gather.sh")
set -euo pipefail

if [[ ${FACTORY_ENABLED-} != true ]]; then
  echo "SWEEP gather: switch off, nothing read"
  exit 0
fi
[[ -n ${PROJECT_GH_TOKEN-} ]] || { echo "::error::BOARD_PROJECT_TOKEN isn't set in environment board"; exit 1; }

here="$(cd "$(dirname "$0")" && pwd)"
# PROJECT_API, PROJECT_JQ_DEFS, project_gh.
# shellcheck source=scripts/lib/project-rest.sh
. "$here/../../scripts/lib/project-rest.sh"

dir=${SWEEP_DIR:?SWEEP_DIR is not set}
mkdir -p "$dir"
r="repos/${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}"

# The factory-done signals (#710): this workflow's newest repository_dispatch runs, cancelled ones
# included, so a pending sweep another replaced still counts. Its only such type is factory-done.
gh api "$r/actions/workflows/sweep.yml/runs?event=repository_dispatch&per_page=30" \
  --jq '[.workflow_runs[] | {created_at}]' >"$dir/done.json"
: >"$dir/issues.ndjson"
for state in ready working review failed; do
  gh api --paginate "$r/issues?state=all&labels=factory:$state&per_page=100" --jq '.[]
    | {number, state, author_association, labels: [.labels[] | {name}], pull_request}' >>"$dir/issues.ndjson"
done
# One entry per issue (an issue with two factory:* labels is listed under both), then the open
# blockers of each open factory:ready issue.
jq -s 'unique_by(.number)' "$dir/issues.ndjson" >"$dir/issues.json"
rm "$dir/issues.ndjson"
blocked='{}'
for n in $(jq -r '.[] | select(.state == "open" and .pull_request == null
  and any(.labels[]; .name == "factory:ready")) | .number' "$dir/issues.json"); do
  [[ $n =~ ^[1-9][0-9]*$ ]] || { echo "::error::unexpected issue number: $n"; exit 1; }
  b=$(gh api --paginate "$r/issues/$n/dependencies/blocked_by?per_page=100" --jq '.[]
    | select(.state == "open") | .number' | jq -sc .)
  blocked=$(jq -c --arg n "$n" --argjson b "$b" '. + {($n): $b}' <<<"$blocked")
done
jq --argjson b "$blocked" 'map(if $b[.number | tostring] then .blocked_by = $b[.number | tostring] else . end)' \
  "$dir/issues.json" >"$dir/issues.tmp"
mv "$dir/issues.tmp" "$dir/issues.json"
# When each open factory:working or factory:review issue was last labelled factory:working (D7,
# D16; #710): under the routine, that claim is the run, live for 3 hours, and the record that keeps
# a PR run from firing twice on one head. null when no such event is listed.
since='{}'
for n in $(jq -r '.[] | select(.state == "open" and .pull_request == null
  and any(.labels[]; .name == "factory:working" or .name == "factory:review")) | .number' "$dir/issues.json"); do
  [[ $n =~ ^[1-9][0-9]*$ ]] || { echo "::error::unexpected issue number: $n"; exit 1; }
  at=$(gh api --paginate "$r/issues/$n/events?per_page=100" --jq '.[]
    | select(.event == "labeled" and .label.name == "factory:working") | .created_at' | tail -n1)
  since=$(jq -c --arg n "$n" --arg at "$at" '. + {($n): (if $at == "" then null else $at end)}' <<<"$since")
done
jq --argjson s "$since" 'map((.number | tostring) as $k | if $s | has($k) then .working_since = $s[$k] else . end)' \
  "$dir/issues.json" >"$dir/issues.tmp"
mv "$dir/issues.tmp" "$dir/issues.json"
gh api --paginate "$r/pulls?state=open&per_page=100" --jq '.[]
  | {number, head: {ref: .head.ref, sha: .head.sha}, user: {login: .user.login}}' | jq -s . >"$dir/pulls.json"
# Each of the App's open PRs: every page of its commits, as one list, and the reviews that can send
# it back (factory-rules.mjs HANDOFF_REVIEWERS, held to it by a test; #711): the admin's Request
# changes starts a revise run as the reviewer's does. Which are the factory's is the sweep's call.
reviewers='["sunny-reviewer[bot]","sssoto17"]'
app=$(jq -c '[.[] | select(.user.login == "sunny-factory[bot]") | .number]' "$dir/pulls.json")
mkdir -p "$dir/commits"
: >"$dir/reviews.ndjson"
for n in $(jq -r '.[]' <<<"$app"); do
  [[ $n =~ ^[1-9][0-9]*$ ]] || { echo "::error::unexpected PR number: $n"; exit 1; }
  gh api --paginate "$r/pulls/$n/commits?per_page=100" --jq '.[] | {sha, commit: {message: .commit.message,
    author: {email: .commit.author.email}, committer: {email: .commit.committer.email, date: .commit.committer.date}}}' |
    jq -s . >"$dir/commits/$n.json"
  gh api --paginate "$r/pulls/$n/reviews?per_page=100" --jq ".[] | select(.user.login | IN(${reviewers}[]))
    | {pr: $n, user: {login: .user.login}, state, commit_id, submitted_at, body}" >>"$dir/reviews.ndjson"
done
jq -s . "$dir/reviews.ndjson" >"$dir/reviews.json"
rm "$dir/reviews.ndjson"
# The App's PRs' mergeable (D11, #710: conflicts first). GitHub works it out in the background
# after a push to main and answers null meanwhile, so a null is read again, up to 4 reads,
# SWEEP_MERGEABLE_WAIT seconds apart (default 3); still null stays null, which isn't a conflict.
mergeable='{}'
for n in $(jq -r '.[]' <<<"$app"); do
  for try in 1 2 3 4; do
    m=$(gh api "$r/pulls/$n" --jq '.mergeable')
    [[ $m == true || $m == false || $try == 4 ]] && break
    sleep "${SWEEP_MERGEABLE_WAIT:-3}"
  done
  [[ $m == true || $m == false ]] || m=null
  mergeable=$(jq -c --arg n "$n" --argjson m "$m" '. + {($n): $m}' <<<"$mergeable")
done
jq --argjson m "$mergeable" 'map(.mergeable = $m[.number | tostring])' "$dir/pulls.json" >"$dir/pulls.tmp"
mv "$dir/pulls.tmp" "$dir/pulls.json"
gh api --paginate "$r/stacks?per_page=100" --jq '.[] | select(.open and .base.ref == "main")
  | {stack: .number, parts: [.pull_requests[] | select(.state == "open") | {number, sha: .head.sha}]}
  | select(.parts != [])' >"$dir/stacks.ndjson"
jq -s . "$dir/stacks.ndjson" |
  node "$here/stack-conflicts.mjs" find "${GITHUB_SERVER_URL:-https://github.com}/$GITHUB_REPOSITORY" >"$dir/conflicts.json" || {
  echo "::warning title=sweep::the stacks weren't checked for conflicts with main (the reason is above): the next sweep checks them"
  echo '[]' >"$dir/conflicts.json"
}
rm "$dir/stacks.ndjson"
gh api --paginate "$r/git/matching-refs/heads/" --jq '.[] | {ref}' | jq -s . >"$dir/refs.json"
gh api "$r/pulls?state=closed&sort=updated&direction=desc&per_page=100" --jq '[.[]
  | select(.user.login == "sunny-factory[bot]") | {number, head: {ref: .head.ref}, merged_at}]' >"$dir/closed.json"

ids=$(project_gh api "$PROJECT_API/fields?per_page=100" --jq '[.[]
  | select(.name == "Priority" or .name == "Week" or .name == "Size") | .id | tostring] | join(",")')
[[ $ids =~ ^[0-9]+,[0-9]+,[0-9]+$ ]] || { echo "::error::the board's Priority, Week and Size fields weren't all found: $ids"; exit 1; }
project_gh api --paginate "$PROJECT_API/items?per_page=100&fields=$ids" --jq "$PROJECT_JQ_DEFS"'
  .[] | select(.content_type == "Issue")
  | {number: .content.number,
     repository_url: (.content.repository_url // (.content.url // "" | sub("/issues/[0-9]+$"; ""))),
     priority: fv("Priority"), week: fv("Week"), size: fv("Size")}' | jq -s . >"$dir/items.json"

echo "SWEEP gather: issues=$(jq length "$dir/issues.json")" \
  "pulls=$(jq length "$dir/pulls.json") closed=$(jq length "$dir/closed.json")" \
  "branches=$(jq length "$dir/refs.json") reviews=$(jq length "$dir/reviews.json")" \
  "done=$(jq length "$dir/done.json") conflicts=$(jq length "$dir/conflicts.json")" \
  "items=$(jq length "$dir/items.json")"
