#!/usr/bin/env bash
# Decides whether review.yml's job reviews this event, before Claude runs, so a head is reviewed
# once (#274; retro 2026-11-15, item F) and only while nobody who counts has approved it (#404).
# Writes run=true|false to GITHUB_OUTPUT and logs one GATE line.
# Tests: .github/scripts/tests/review-gate.test.mjs.
#
# Env: ACTION (github.event.action: the log, and the #641 exception's `labeled`), BOT (the App's
# slug), ADMIN (the admin's login), DEFAULT_BRANCH, EVENT_BASE (github.event.pull_request.base.ref,
# the base claude-code-action restores config from), PR_JSON and REVIEWS (the PR and its reviews as
# gather writes them: number, head_sha, base and labels; author, state, body, commit_id), BASE_FILES
# (read only when the base isn't DEFAULT_BRANCH: the paths the base branch's live tip, from
# git/ref, changes since DEFAULT_BRANCH, REST compare; #473), GITHUB_REPOSITORY, GITHUB_OUTPUT, and
# gh's token for GET stacks. An unreadable file, or stacks it can't read, fail the step rather than
# guess.
set -euo pipefail
: "${EVENT_BASE:?}" # unset is a broken workflow, not a retarget: fail rather than skip every PR

skip() {
  echo "GATE skip: $1 (event: $ACTION)"
  echo "run=false" >>"$GITHUB_OUTPUT"
  exit 0
}

head=$(jq -er .head_sha "$PR_JSON")
base=$(jq -er .base "$PR_JSON")
labelled=$(jq '.labels | index("review:admin") != null' "$PR_JSON")

# Retargeted since the event (#473): claude-code-action restores config from the event's
# pull_request.base.ref (src/entrypoints/run.ts at the pinned SHA), while everything here, and
# post-review.sh's race check, read the live base. A part whose part below merged moves to the
# default branch, so the action would restore from the old part's branch, unreviewed, while the
# gate saw no stacked part at all. Different bases: nothing runs; the next push or ready mark
# reviews the PR on its new base.
[[ $base == "$EVENT_BASE" ]] ||
  skip "retargeted: the event's base was ${EVENT_BASE//[^A-Za-z0-9._\/-]/%}, the live base is ${base//[^A-Za-z0-9._\/-]/%}"

# A PR into `release` (#987; ADR-0002, "Release gate", D7.3) is the admin's release review, by
# REVIEW.md's release mode, run by a reviewer the coordinator dispatches: its range is far past the
# split size, and it merges as a merge commit, by the admin. So this App never reviews or approves
# it, and post-review.sh never turns its auto-merge on. Before the stack check, so a stack based on
# `release` is skipped too, and before the labelled exceptions, whatever the event.
[[ $base != release ]] || skip "release: the release review is the admin's (ADR-0002, \"Release gate\")"

# Stacked parts (#404; admin, 21 Nov 2026). The trigger takes every base, so a part of a native
# stack is reviewed on its own base. A PR on another base outside a stack is hand-chained, which
# `guard / stack-base` refuses, so it gets no review either. The stack comes from the stacks API
# (the guard's --stack-of), never `stack` on the event or on GET pulls/<n>, which GitHub stopped
# serving (#1167). Parts open as drafts and are marked ready once linked (#358), so a ready part
# already has its stack.
if [[ $base != "$DEFAULT_BRANCH" ]]; then
  # A name only git's plainest characters make up: post-review.sh reads origin/<base> by name.
  [[ $base =~ ^[A-Za-z0-9._/-]+$ ]] || skip "odd base name: ${base//[^A-Za-z0-9._\/-]/%}"
  pr=$(jq -er '.number | select(type == "number")' "$PR_JSON")
  stack=$(node "$(dirname "${BASH_SOURCE[0]}")/stack-base-guard.mjs" --stack-of "$GITHUB_REPOSITORY" "$pr")
  [[ -n $(jq -r '.number // empty' <<<"$stack") ]] || skip "hand-chained: based on $base, not $DEFAULT_BRANCH, and in no native stack"
  # claude-code-action restores these paths from origin/<base.ref> before Claude starts
  # (SENSITIVE_PATHS in src/github/operations/restore-config.ts at the pinned SHA). Above part 1
  # that ref is the part below's branch, not yet merged, so a review there would run with config
  # nobody has reviewed. The compare lists at most 300 files: 300 may hide one, so it skips too.
  # Re-check this list against SENSITIVE_PATHS whenever review.yml's claude-code-action pin moves.
  restored=$(jq '(length >= 300) or any(.[]; test(
    "^(\\.claude|\\.mcp\\.json|\\.claude\\.json|\\.gitmodules|\\.ripgreprc|CLAUDE\\.md|CLAUDE\\.local\\.md|\\.husky)(/|$)"))' \
    "$BASE_FILES")
  if [[ $restored == true ]]; then
    echo "::warning title=No review on this stacked part::the stack below changes config that claude-code-action restores from the base ($base). Review it by hand (#404)."
    skip "restored config: the stack below $head changes a path the action restores from $base"
  fi
fi

# A head counts as reviewed only when this App posted a review on it with a non-blank body: the
# summary review, which post-review.sh posts last. Each line or file comment it posts first is a
# COMMENTED review of its own with an empty body (PR #280, 2a46ae8), so a run that died between
# its comments and its summary doesn't count, and the next event reviews the head again.
reviewed=$(jq --arg u "${BOT}[bot]" --arg head "$head" \
  'any(.[]; .author == $u and .commit_id == $head and ((.body // "") | test("\\S")))' "$REVIEWS")
# A head approved by the admin or by this App needs no review (#404). Only this head: a push
# after the approval is a new head. A dismissed approval reads DISMISSED, so it doesn't count.
head_approved=$(jq --arg bot "${BOT}[bot]" --arg admin "$ADMIN" --arg head "$head" \
  'any(.[]; .state == "APPROVED" and .commit_id == $head and (.author == $bot or .author == $admin))' \
  "$REVIEWS")
# The exception (ADR-0002, test (e)): review:admin on the PR while an approval of this App still
# stands means the label came after it (post-review.sh never approves a labelled PR), so the
# review runs again to dismiss it and turn auto-merge off. Whatever the event: a reopened run at
# the same head can cancel the labeled one (the job's cancel-in-progress) and must finish its
# work. A dismissed approval reads DISMISSED, so once a run has withdrawn it, nothing re-runs.
# Any commit counts, as post-review.sh's dismiss does. It, and the exception below, win over the
# two skips after them.
approved=$(jq --arg u "${BOT}[bot]" 'any(.[]; .author == $u and .state == "APPROVED")' "$REVIEWS")
# The second exception (#641; admin, 26 Nov 2026): review:admin added while this App's Request
# changes stands on this head may answer a finding without a push, so the review runs again. Its
# re-run approves or dismisses its own Request changes once the findings are fixed, and requests
# changes again otherwise (ADR-0002, "The bot's earlier Request changes"). Standing means its
# latest review that isn't a plain comment: a COMMENTED review doesn't replace a Request changes,
# and a dismissed one reads DISMISSED, as GitHub counts them.
# Only on `labeled`: once per head holds for every other event.
changes_requested=false
if [[ $ACTION == labeled ]]; then
  changes_requested=$(jq --arg u "${BOT}[bot]" --arg head "$head" \
    '[.[] | select(.author == $u and .state != "COMMENTED")] | last |
      (. != null and .state == "CHANGES_REQUESTED" and .commit_id == $head)' "$REVIEWS")
fi

if [[ ! ($labelled == true && ($approved == true || $changes_requested == true)) ]]; then
  [[ $head_approved != true ]] || skip "approved: the admin or ${BOT} already approved $head"
  [[ $reviewed != true ]] || skip "${BOT} already reviewed $head"
fi

echo "GATE run: event $ACTION, head $head, base $base, reviewed=$reviewed head_approved=$head_approved labelled=$labelled approved=$approved changes_requested=$changes_requested"
echo "run=true" >>"$GITHUB_OUTPUT"
