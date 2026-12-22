#!/usr/bin/env bash
# What a `/factory revise <PR>` run acts on (#711; ADR-0012, section 3, D11), and its CI fix round
# (D7), read over REST and printed for the run.
# Usage: scripts/factory/revise-findings.sh <PR>
# It prints only text by the hand-off reviewers (`reviewers`: sunny-reviewer[bot] and the admin,
# factory-rules.mjs HANDOFF_REVIEWERS, held to it by a test), and only since the last round:
#   - each one's newest verdict on the PR (as factory-review.mjs reads one: the reviewer's
#     non-empty body, the admin's Request changes or Approve), and only when it asks for fixes as
#     the sweep's revise trigger does (wantsFixes: Request changes, or a body that starts "merge
#     after fixes") and has a body: an Approve, a plain comment, or a Request changes a later
#     verdict superseded yields nothing;
#   - each unresolved review thread with a comment of theirs, with their comments only.
# Every other account's review, thread or comment is never printed: the repo is public, so a third
# account's text is data, never a finding. Issue comments on the PR aren't read.
# The last round is the one that made the PR's newest commit carrying `Factory-Run: revise <PR>`
# (ADR-0012, section 6), and it started when the sweep claimed it: the issue's newest
# `factory:working` label before that commit's committer date. A review or comment after the claim
# is new, so one that landed while that round ran is read again by this one rather than lost.
# For a PR in a stack (#1113; ADR-0012, section 9) the round is the whole stack's: the findings of
# every open part, each line naming its PR, since the newest commit that carries
# `Factory-Run: revise <PR>` for any of them.
# With no claim read (a manual fire), the commit's date stands in. With no such commit, everything
# since the PR opened is new.
# The round: the line `CI fix rounds: <k> of 2` in the `**Factory plan**` comment (plan-comment.sh,
# by the owner, a member or a collaborator) on the PR's issue, its branch's <N>; none reads as 0.
# The run writes k+1 there once its round is pushed. That line is the one counter (D7): the sweep
# keeps none.
# Exit codes: 0 findings printed, last line `revise-findings: <n> findings for CI fix round <k+1>
# of 2`; 1 nothing to act on (the line says so); 3 the cap: 2 rounds already, the findings printed
# for the cap comment (scripts/factory/finish.sh cap); 2 refused, nothing printed on stdout: bad
# arguments, a read that failed, or not an open sunny-factory[bot] PR from a <N>-<slug> branch.
# Tests: scripts/factory/revise-findings.test.sh. Needs bash 4+, jq and an authenticated gh.
set -uo pipefail

REPO=sssoto17/sunny-pastures
P=repos/$REPO
STACK_OF=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../../.github/scripts/stack-base-guard.mjs
MAX_ROUNDS=2
reviewers='["sunny-reviewer[bot]","sssoto17"]'

refuse() {
  echo "revise-findings: $1" >&2
  exit 2
}

(($# == 1)) && [[ $1 =~ ^[1-9][0-9]*$ ]] || {
  echo "usage: scripts/factory/revise-findings.sh <PR>" >&2
  exit 2
}
pr=$1

pull=$(gh api "$P/pulls/$pr" --jq '[.state, .user.login, .head.ref] | join(" ")') ||
  refuse "can't read PR #$pr"
[[ $pull =~ ^open\ sunny-factory\[bot\]\ (([1-9][0-9]*)-[a-z0-9]+(-[a-z0-9]+)*)$ ]] ||
  refuse "PR #$pr isn't an open sunny-factory[bot] PR from a <N>-<slug> branch (read: $pull)"
branch=${BASH_REMATCH[1]} n=${BASH_REMATCH[2]}

# The open parts of its stack, bottom first, as [{number, ref}]; the PR alone outside one.
stack=$(node "$STACK_OF" --stack-of "$REPO" "$pr") || refuse "can't read PR #$pr's stack"
parts=$(jq -c --argjson pr "$pr" --arg ref "$branch" '[.parts // [] | .[] | select(.state == "open")
  | {number, ref: .head.ref}] | if length > 1 then . else [{number: $pr, ref: $ref}] end' <<<"$stack") ||
  refuse "can't read PR #$pr's stack"
jq -e --arg n "$n" 'all(.ref | startswith("\($n)-"))' <<<"$parts" >/dev/null ||
  refuse "PR #$pr's stack holds a part from another issue's branch"

# Each read as one JSON array, every page.
read_all() { # path jq-object
  local rows
  rows=$(gh api --paginate "$P/$1" --jq ".[] | $2") || return 1
  jq -sc . <<<"$rows"
}
commits='[]' reviews='[]' comments='[]' threads='[]'
add() { jq -c --argjson more "$2" '. + $more' <<<"$1"; } # list more -> both
for p in $(jq -r '.[].number' <<<"$parts"); do
  got=$(read_all "pulls/$p/commits?per_page=100" '{message: .commit.message, date: .commit.committer.date, sha}') &&
    commits=$(add "$commits" "$got") || refuse "can't read PR #$p's commits"
  got=$(read_all "pulls/$p/reviews?per_page=100" "{pr: $p, id, user: .user.login, state, body, submitted_at}") &&
    reviews=$(add "$reviews" "$got") || refuse "can't read PR #$p's reviews"
  got=$(read_all "pulls/$p/comments?per_page=100" '{id, user: .user.login, body, created_at}') &&
    comments=$(add "$comments" "$got") || refuse "can't read PR #$p's review comments"
  # Thread resolution isn't in REST's review comments; the cloud proxy serves it here
  # (docs/agents/github-rest.md, "The proxy's own routes"; #711).
  got=$(gh api "$P/pulls/$p/ccr/review_threads" --jq "[.[] | {pr: $p, resolved, outdated, path, line, comment_ids}]") &&
    threads=$(add "$threads" "$got") || refuse "can't read PR #$p's review threads"
done
plans=$(read_all "issues/$n/comments?per_page=100" 'select((.author_association | IN("OWNER", "MEMBER", "COLLABORATOR"))
  and (.body | startswith("**Factory plan**"))) | {body}') || refuse "can't read issue #$n's comments"

claims=$(read_all "issues/$n/events?per_page=100" 'select(.event == "labeled"
  and .label.name == "factory:working") | {at: .created_at}') || refuse "can't read issue #$n's events"

last=$(jq -r --argjson parts "$parts" '($parts | map(.number | tostring) | join("|")) as $prs
  | [.[] | select(.message | test("(^|\n)Factory-Run: revise (\($prs))(\n|$)"))]
  | max_by(.date) // empty | "\(.date) \(.sha[0:7])"' <<<"$commits") || refuse "can't read the last round"
since=''
if [[ -n $last ]]; then
  since=$(jq -r --arg at "${last%% *}" '[.[].at | select(fromdateiso8601 < ($at | fromdateiso8601))]
    | max // $at' <<<"$claims") || refuse "can't read the last round's claim"
fi
rounds=$(jq -r 'first.body // "" | [match("(?m)^CI fix rounds: ([0-9]+) of [0-9]+$").captures[0].string] | first // "0"' \
  <<<"$plans") || refuse "can't read the round count in #$n's plan comment"

list=$(jq -rn --argjson parts "$parts" --argjson who "$reviewers" --arg since "$since" \
  --argjson reviews "$reviews" --argjson comments "$comments" --argjson threads "$threads" '
  def new: $since == "" or (fromdateiso8601 > ($since | fromdateiso8601));
  def trusted: .user | IN($who[]);
  def of: if ($parts | length) > 1 then "PR #\(.pr), " else "" end;
  def indent: split("\n") | map("   " + .) | join("\n");
  def said: (.body // "") | test("\\S");
  def verdict: if .user == "sunny-reviewer[bot]" then said
    else .state == "CHANGES_REQUESTED" or .state == "APPROVED" end;
  def fixes: .state == "CHANGES_REQUESTED" or ((.body // "") | test("^\\s*merge after fixes\\b"; "i"));
  [ ($reviews | map(select(trusted and .state != "DISMISSED" and .state != "PENDING" and verdict))
      | group_by([.pr, .user]) | map(max_by(.submitted_at)) | .[]
      | select(fixes and said) | select(.submitted_at | new)
      | {at: .submitted_at, head: "\(of)review \(.id), \(.user), \(.state), \(.submitted_at)", body}),
    ($threads[] | select(.resolved | not) | . as $t
      | [$comments[] | select(.id | IN($t.comment_ids[])) | select(trusted)] as $own
      | select($own | any(.created_at | new))
      | {at: ($own | map(.created_at) | max),
         head: "\($t | of)thread \($t.path):\($t.line // "?"), unresolved\(if $t.outdated then ", outdated" else "" end)",
         body: ($own | map("\(.user), \(.created_at): \(.body)") | join("\n\n"))}) ]
  | sort_by(.at) | to_entries | map("\(.key + 1). \(.value.head):\n\(.value.body | indent)")
  | join("\n")') || refuse "can't list the findings"
count=$(grep -c '^[0-9][0-9]*\. ' <<<"$list")

echo "PR #$pr, branch $branch, issue #$n: CI fix rounds so far: $rounds of $MAX_ROUNDS"
jq -r 'if length > 1 then "Stack, bottom to top: " + (map("PR #\(.number) \(.ref)") | join(", ")) else empty end' <<<"$parts"
if [[ -n $since ]]; then
  echo "Findings by sunny-reviewer[bot] and sssoto17 since the last round (${last#* }, started $since):"
else
  echo "Findings by sunny-reviewer[bot] and sssoto17 since the PR opened (no round yet):"
fi
if ((count == 0)); then
  echo "revise-findings: nothing to act on since the last round"
  exit 1
fi
printf '\n%s\n\n' "$list"
if ((rounds >= MAX_ROUNDS)); then
  echo "revise-findings: the cap: $rounds CI fix rounds already (D7); $count findings for the cap comment"
  exit 3
fi
echo "revise-findings: $count findings for CI fix round $((rounds + 1)) of $MAX_ROUNDS"
