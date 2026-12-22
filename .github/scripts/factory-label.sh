#!/usr/bin/env bash
# One factory:* label move on one issue (#619; ADR-0002, area 2, "The factory sweep, built"): the
# transition code of the sweep. An issue carries at most one of factory:ready, factory:working,
# factory:review and factory:failed; this sets it to TO (or to none) by removing every other
# factory:* label first and then adding TO, so no moment has two. Moving into factory:failed also
# posts one comment on the issue: WHY, the stop reason the run recorded when SINCE is given
# (factory-stop-reason.mjs reads it from the issue's comments), and how to retry. sweep.yml's
# `labels` job runs it for each move the sweep planned (the reconcile, and factory:working on what
# it fires), with the App's token, minted with issues: write in that job only.
#
# The factory:* labels and their order come from .github/scripts/factory-rules.mjs (FACTORY_LABELS,
# #781): a state is a label's name after `factory:`.
# Env: GH_TOKEN (the App's token), GITHUB_REPOSITORY, ISSUE (a number), TO (a state, or none), WHY
# (one line: the log and the comment), FROM (optional: space-separated states; then the move
# happens only when the issue carries one of them), SINCE (optional: when the run that ended was
# claimed; a reason that can't be read is said in the comment, and never stops the move). Logs
# one `LABEL` line. Exit codes: 0 moved or nothing to do, 1 a bad input or a failed write (the step
# fails rather than leave a half-made move unsaid).
# Tests: .github/scripts/tests/factory-label.test.mjs
set -euo pipefail

r="repos/${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}"
here="$(cd "$(dirname "$0")" && pwd)"
labels=$(node "$here/factory-rules.mjs" labels)
if [[ -z $labels ]] || grep -qvx 'factory:[a-z][a-z]*' <<<"$labels"; then
  echo "::error::factory-label: factory-rules.mjs gave no factory:* labels"; exit 1
fi
names=${labels//factory:/}
states=" ${names//$'\n'/ } none "
issue=${ISSUE-}
to=${TO-}
why=${WHY:-no reason given}
[[ $issue =~ ^[1-9][0-9]{0,6}$ ]] || { echo "::error::factory-label: not an issue number: $(printf %q "$issue")"; exit 1; }
[[ $to =~ ^[a-z]+$ && $states == *" $to "* ]] || { echo "::error::factory-label: not a factory state: $(printf %q "$to")"; exit 1; }
# WHY reaches the log on one line: a line break can't start a workflow command of its own.
why=${why//$'\r'/ }
why=${why//$'\n'/ }

# The issue's factory:* states, in the module's order.
set_json=$(jq -Rsc 'split("\n") | map(select(. != ""))' <<<"$labels")
have=$(gh api "$r/issues/$issue" --jq "[.labels[].name] as \$on
  | [${set_json}[] | select(IN(\$on[])) | ltrimstr(\"factory:\")] | join(\" \")")
was=${have:-none}
carries() { [[ " $have " == *" $1 "* ]]; }
if [[ -n ${FROM-} ]]; then
  hit=false
  for s in $FROM; do if carries "$s"; then hit=true; fi; done
  [[ $hit == true ]] || { echo "LABEL #$issue: left at $was, not one of: $FROM ($why)"; exit 0; }
fi
if [[ $have == "${to/none/}" ]]; then
  echo "LABEL #$issue: already $was ($why)"
  exit 0
fi

for s in $have; do
  [[ $s == "$to" ]] || gh api -X DELETE "$r/issues/$issue/labels/factory:$s" --silent
done
if [[ $to != none ]] && ! carries "$to"; then
  gh api -X POST "$r/issues/$issue/labels" -f "labels[]=factory:$to" --silent
fi
echo "LABEL #$issue: $was -> $to ($why)"

stop_reason() { # the Markdown that says why the run claimed at SINCE stopped
  gh api --paginate "$r/issues/$issue/comments?per_page=100" \
    --jq '.[] | {body, author_association, updated_at, html_url}' |
    jq -s . | node "$here/factory-stop-reason.mjs"
}

if [[ $to == failed ]] && ! carries failed; then
  body=$(mktemp)
  {
    printf '`factory:failed`: %s\n\n' "$why"
    if [[ -n ${SINCE-} ]]; then
      reason=$(stop_reason) || reason="The run's stop reason couldn't be read from this issue's comments."
      printf '%s\n\n' "$reason"
    fi
    printf 'To retry, add `factory:ready`: the next sweep removes `factory:failed`.\n'
  } >"$body"
  gh api -X POST "$r/issues/$issue/comments" -F "body=@$body" --silent
  rm -f "$body"
  echo "LABEL #$issue: commented the reason"
fi
