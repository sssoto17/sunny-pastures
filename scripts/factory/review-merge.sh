#!/usr/bin/env bash
# Merges the review personas' reports into one go/no-go for a `/factory` run (#723; ADR-0012,
# section 3, the cycle, and section 4, D7: 2 in-run review rounds).
# Usage: scripts/factory/review-merge.sh --round <1|2> --dir <folder> <persona>...
# Reads <folder>/<persona>.md for each persona given (the route's `personas` that have a file in
# .claude/agents/, or `self-review` until #709 adds them), each in REVIEW.md's Report format: the
# verdict on the first line, then the Findings list. A persona holds the round with a Required
# finding, or with a verdict other than `merge` (counted as one Required finding, its verdict
# named). Optional findings and nits are notes, never printed.
# Prints, and its last line says, one of:
#   exit 0: go. `review-merge: go: round <r> of 2, …`.
#   exit 1: no-go in round 1. The Required findings, one item per finding named by its persona,
#           under `Required findings for /build (round 1 of 2):`: the run fixes them with /build,
#           then reviews again as round 2.
#   exit 3: no-go in round 2, the cap. The same list under `Required findings still open after 2
#           in-run review rounds (D7):`: the run fixes nothing more and opens the PR with the list
#           under Concerns and review:admin.
#   exit 2: refused, nothing on stdout: a round other than 1 or 2 (a third round never starts), a
#           persona with no report or named twice, a report with no verdict line, no node or jq
#           (or one that fails), bad arguments.
# The Findings list is read by requiredFindings in .github/scripts/factory-review.mjs, the parser
# the CI reviewer's fix rounds use, so the two read a report the same way.
# Tests: scripts/factory/review-merge.test.sh. Needs bash 4+, node and jq.
set -uo pipefail

usage() {
  echo "usage: scripts/factory/review-merge.sh --round <1|2> --dir <folder> <persona>..." >&2
  exit 2
}
refuse() {
  echo "review-merge: $1" >&2
  exit 2
}

[[ ${1:-} == --round && ${3:-} == --dir ]] && (($# >= 5)) || usage
# Fail closed: without node or jq no finding is read, and an empty count would read as go.
command -v node >/dev/null && command -v jq >/dev/null || refuse "needs node and jq on PATH"
round=$2 dir=$4
shift 4
[[ $round =~ ^[12]$ ]] || refuse "round $round: a third round never starts (D7: 2 rounds)"
[[ -d $dir ]] || usage
parser="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.github/scripts/factory-review.mjs"

items=''
count=0
seen=' '
for persona; do
  [[ $persona =~ ^[a-z0-9]+(-[a-z0-9]+)*$ && $seen != *" $persona "* ]] || usage
  seen+="$persona "
  file=$dir/$persona.md
  [[ -f $file && -r $file ]] || refuse "no report from $persona ($file)"
  verdict=$(grep -m1 -v '^[[:space:]]*$' "$file" | sed "s/’/'/g" | tr '[:upper:]' '[:lower:]')
  [[ $verdict =~ ^(merge\ after\ fixes|don\'t\ merge|merge)([^a-z]|$) ]] ||
    refuse "$persona's report has no verdict line (merge, merge after fixes or don't merge)"
  verdict=${BASH_REMATCH[1]}
  found=$(node --input-type=module -e '
    const { requiredFindings } = await import(process.argv[1]);
    const { readFileSync } = await import("node:fs");
    console.log(JSON.stringify(requiredFindings(readFileSync(process.argv[2], "utf8"))));
  ' "$parser" "$file") || refuse "can't read $persona's report"
  n=$(jq length <<<"$found") && [[ $n =~ ^[0-9]+$ ]] || refuse "can't count $persona's findings"
  if ((n == 0)) && [[ $verdict != merge ]]; then
    found=$(jq -n --arg v "$verdict" \
      '["[Required] its verdict is \"\($v)\" with no Required finding listed; read its report"]') ||
      refuse "can't list $persona's verdict"
    n=1
  fi
  ((n == 0)) && continue
  count=$((count + n))
  # Each item as `- <persona>: <its first line>`, its continuation lines indented under it.
  items+=$(jq -r --arg p "$persona" '.[] | sub("^\\s*(\\d+[.)]|[-*])\\s+"; "")
    | split("\n") | "- \($p): \(.[0])" + (.[1:] | map("\n  " + .) | join(""))' <<<"$found")$'\n' ||
    refuse "can't list $persona's findings"
done

if ((count == 0)); then
  (($# == 1)) && s='' || s=s
  echo "review-merge: go: round $round of 2, $# persona$s, no Required finding"
  exit 0
fi
((count == 1)) && s='' || s=s
if ((round == 1)); then
  echo "Required findings for /build (round 1 of 2):"
  printf '%s' "$items"
  echo "review-merge: no-go: round 1 of 2, $count Required finding$s: back to /build"
  exit 1
fi
echo "Required findings still open after 2 in-run review rounds (D7):"
printf '%s' "$items"
echo "review-merge: no-go at the cap: round 2 of 2, $count Required finding$s still open: open the PR with them under Concerns and review:admin"
exit 3
