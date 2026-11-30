#!/usr/bin/env bash
# Tests for review-merge.sh through its command line, on the fixture reports in
# fixtures/review-merge/ (REVIEW.md's Report format), each copied in as a persona's report.
# Run: bash scripts/factory/review-merge.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/review-merge-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
script=$here/review-merge.sh
fixtures=$here/fixtures/review-merge

reset() { rm -rf "$work/r" && mkdir "$work/r"; }
put() { cp "$fixtures/$2.md" "$work/r/$1.md"; } # persona fixture
run() { # args... -> code, out, err, last
  out=$(bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
  last=${out##*$'\n'}
}
check() { # name command...
  if "${@:2}"; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n' "$1" "$code" "$out" "$err"
  fi
}
has() { grep -qF -- "$1" <<<"$out"; }
lacks() { ! grep -qF -- "$1" <<<"$out"; }

# --- go: no persona has a Required finding ------------------------------------------------------
reset
put code-reviewer clean && put security-auditor clean
run --round 1 --dir "$work/r" code-reviewer security-auditor
check 'go: exits 0' test "$code" -eq 0
check 'go: says go, with the round and the personas' test "$last" == \
  'review-merge: go: round 1 of 2, 2 personas, no Required finding'
check 'go: an Optional finding is a note, not a fix' lacks 'clearer name'

# --- no-go in round 1: the Required findings go back to /build ----------------------------------
reset
put code-reviewer clean && put test-engineer required
run --round 1 --dir "$work/r" code-reviewer test-engineer
check 'no-go: exits 1' test "$code" -eq 1
check 'no-go: back to /build' test "$last" == \
  'review-merge: no-go: round 1 of 2, 2 Required findings: back to /build'
check 'no-go: heads the list for /build' has 'Required findings for /build (round 1 of 2):'
check 'no-go: each finding, with its persona' has \
  '- test-engineer: [Required, confirmed] The cap lets a third round start. Evidence: review-merge.sh:40, `--round 3`'
check 'no-go: a finding keeps its continuation line' has $'--round 3`\n  exits 0. Fix: refuse a round past 2.'
check 'no-go: the second Required finding too' has \
  '- test-engineer: [Required, unverified] No test reads a report without a verdict. Fix: add one.'
check 'no-go: Optional findings stay out' lacks 'Name the persona'
check "no-go: a clean persona's findings stay out" lacks 'code-reviewer:'

# A verdict that isn't `merge` holds the round even when it lists no Required finding.
reset
put security-auditor dont
run --round 1 --dir "$work/r" security-auditor
check "don't merge: no-go" test "$code" -eq 1
check "don't merge: names the persona's verdict" has \
  "- security-auditor: [Required] its verdict is \"don't merge\" with no Required finding listed;"

sed "s/^don't/Don’t/" "$fixtures/dont.md" >"$work/r/security-auditor.md"
run --round 1 --dir "$work/r" security-auditor
check "Don’t merge, a curly apostrophe and a capital: read as don't merge" test "$code" -eq 1

# --- no-go in round 2: the cap; the open findings go under the PR's Concerns --------------------
reset
put code-reviewer required
run --round 2 --dir "$work/r" code-reviewer
check 'cap: exits 3' test "$code" -eq 3
check 'cap: opens the PR with the findings under Concerns' test "$last" == \
  'review-merge: no-go at the cap: round 2 of 2, 2 Required findings still open: open the PR with them under Concerns and review:admin'
check 'cap: heads the list for Concerns' has \
  'Required findings still open after 2 in-run review rounds (D7):'
check 'cap: lists the findings' has '- code-reviewer: [Required, confirmed] The cap lets a third round start.'
check 'cap: nothing goes back to /build' lacks 'back to /build'
put code-reviewer clean
run --round 2 --dir "$work/r" code-reviewer
check 'round 2 clean: go' test "$last" == 'review-merge: go: round 2 of 2, 1 persona, no Required finding'

# --- a third round never starts (D7) ------------------------------------------------------------
reset
put code-reviewer required
for r in 3 0 x; do
  run --round "$r" --dir "$work/r" code-reviewer
  check "round $r: refused" test "$code" -eq 2
  check "round $r: prints nothing" test -z "$out"
done
check 'round x: names the cap' grep -q 'a third round never starts (D7: 2 rounds)' <<<"$err"

# --- every persona given must have reported ------------------------------------------------------
reset
put code-reviewer clean
run --round 1 --dir "$work/r" code-reviewer security-auditor
check 'a missing report: refused' test "$code" -eq 2
check 'a missing report: names the persona' grep -q 'no report from security-auditor' <<<"$err"
check 'a missing report: no verdict printed' test -z "$out"
put security-auditor no-verdict
run --round 1 --dir "$work/r" code-reviewer security-auditor
check 'no verdict line: refused' test "$code" -eq 2
check 'no verdict line: names the persona' grep -q "security-auditor's report has no verdict" <<<"$err"
run --round 1 --dir "$work/r"
check 'no persona: refused' test "$code" -eq 2
run --round 1 --dir "$work/r" ../code-reviewer
check 'a persona that is a path: refused' test "$code" -eq 2
run --round 1 --dir "$work/r" code-reviewer code-reviewer
check 'a persona named twice: refused' test "$code" -eq 2

# Fail closed: with no jq, or a jq that fails, the findings can't be counted, so never go.
mkdir -p "$work/nojq" "$work/badjq"
for t in node grep sed tr dirname; do ln -sf "$(command -v "$t")" "$work/nojq/$t"; done
printf '#!/usr/bin/env bash\nexit 1\n' >"$work/badjq/jq" && chmod +x "$work/badjq/jq"
reset
put code-reviewer required
out=$(PATH=$work/nojq "$BASH" "$script" --round 1 --dir "$work/r" code-reviewer 2>"$work/err")
code=$? err=$(cat "$work/err")
check 'no jq: refused' test "$code" -eq 2
check 'no jq: says why' grep -q 'needs node and jq on PATH' <<<"$err"
PATH=$work/badjq:$PATH run --round 1 --dir "$work/r" code-reviewer
check 'a jq that fails: refused' test "$code" -eq 2
check 'a jq that fails: names the persona' grep -q "can't count code-reviewer's findings" <<<"$err"

# Until #709 adds the persona files, the one self-review is the one persona.
reset
put self-review required
run --round 1 --dir "$work/r" self-review
check 'self-review: no-go like any persona' test "$code" -eq 1
check 'self-review: named as the persona' has '- self-review: [Required, confirmed]'

echo "review-merge.test.sh: $pass passed, $fail failed"
((fail == 0))
