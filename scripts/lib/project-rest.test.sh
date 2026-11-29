#!/usr/bin/env bash
# Tests for scripts/lib/project-rest.sh: the jq definitions read field values the way GitHub's REST
# Projects API returns them, a 403 is told apart from other failures, and a finishing command is
# quoted so it can be pasted. The item below is cut from the example of "Get an item for a user
# owned project" in GitHub's REST description (github/rest-api-description,
# components/examples/projects-v2-item-with-content), so the expected values come from GitHub,
# not from this code.
# Run: bash scripts/lib/project-rest.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/lib/project-rest.sh
. "$here/project-rest.sh"
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/project-rest-test.XXXXXX")
trap 'rm -rf "$work"' EXIT

check() { # message expected actual
  if [[ $2 == "$3" ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  expected: %s\n  actual:   %s\n' "$1" "$2" "$3"
  fi
}

ITEM='{"id": 13, "content_type": "PullRequest", "fields": [
  {"id": 1, "name": "Title", "data_type": "title",
   "value": {"raw": "It seemed to me", "html": "It seemed to me", "number": 6}},
  {"id": 3, "name": "Status", "data_type": "single_select",
   "value": {"id": "98236657", "name": {"raw": "Done", "html": "Done"}, "color": "PURPLE",
             "description": {"raw": "This has been completed", "html": "This has been completed"}}},
  {"id": 8, "name": "Type", "data_type": "issue_type", "value": null},
  {"id": 12, "name": "Estimate", "data_type": "number", "value": 3},
  {"id": 13, "name": "Week", "data_type": "iteration",
   "value": {"id": "iter_1", "title": {"raw": "Sprint 1", "html": "Sprint 1"},
             "start_date": "2022-07-01", "duration": 14}}]}'

fv() { jq -r "$PROJECT_JQ_DEFS"' fv($ARGS.positional[0]) // "-"' --args "$1" <<<"$ITEM"; }
check "a single-select value reads as its option's name" Done "$(fv Status)"
check "a null value reads as null" - "$(fv Type)"
check "a number value reads as itself" 3 "$(fv Estimate)"
check "an iteration value reads as its title" "Sprint 1" "$(fv Week)"
check "a field the item lacks reads as null" - "$(fv Priority)"

check "the endpoints are the user-owned Project's" users/sssoto17/projectsV2/3 "$PROJECT_API"
check "the skipped-step exit code is its own" 4 "$PROJECT_SKIPPED"
[[ $PROJECT_REFUSED_WHY == *"gh auth refresh -h github.com -s project"* ]]
check "the refusal's reason names the local fix too" 0 "$?"

# The cloud proxy's answer, as gh printed it on 18 Nov 2026 from a cloud session.
echo 'gh: This GitHub API path is not available: sessions are bound to their configured repositories. Use repository-scoped endpoints (repos/{owner}/{repo}/...). (HTTP 403)' >"$work/err"
project_refused "$work/err"
check "the proxy's 403 is a refusal" 0 "$?"
echo 'gh: Not Found (HTTP 404)' >"$work/err"
project_refused "$work/err"
check "a 404 is not a refusal" 1 "$?"
project_refused "$work/none"
check "no error file is not a refusal" 1 "$?"

check "a finishing command quotes its arguments" 'scripts/issue-fields.sh 47 --week Wk\ 2' \
  "$(project_rerun scripts/issue-fields.sh 47 --week "Wk 2")"
check "a finishing command with no arguments" scripts/missing-fields.sh \
  "$(project_rerun scripts/missing-fields.sh)"

# --- project_read: the one Project reader (#547) -------------------------------------------------
# Through the REST fake (gh-rest-fake.sh) on PATH, over the Project's fields and items as JSON.
mkdir -p "$work/bin"
cp "$here/gh-rest-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
st=$work/gh
PATH="$work/bin:$PATH"
read_reset() { # -> the fake's state: three fields and two items
  rm -rf "$st"
  mkdir -p "$st/get/$PROJECT_API"
  echo '[{"id": 1, "name": "Title", "data_type": "title"},
    {"id": 5, "name": "Size", "data_type": "single_select"},
    {"id": 3, "name": "Week", "data_type": "iteration", "configuration": {"iterations": [
      {"id": "w2", "title": {"raw": "Wk 2", "html": "Wk 2"}, "start_date": "2026-11-09", "duration": 7}]}},
    {"id": 4, "name": "Status", "data_type": "single_select"}]' >"$st/get/$PROJECT_API/fields"
  echo '[{"id": 10, "content": {"number": 81}, "fields": [
      {"id": 5, "name": "Size", "value": {"id": "m", "name": {"raw": "M", "html": "M"}}},
      {"id": 3, "name": "Week", "value": {"id": "w2", "title": {"raw": "Wk 2", "html": "Wk 2"}}}]},
    {"id": 11, "content": {"number": 82}, "fields": []}]' >"$st/get/$PROJECT_API/items"
}
ITEMS='.[] | [.content.number, (fv("Size") // "-"), (fv("Week") // "-")] | @tsv'
WEEKS='.[] | select(.name == "Week") | iterations | [(.title | txt), .start_date] | @tsv'
calls_of() { # -> each call of the fake on one line
  awk '$0 == "--" { print line; line = ""; next } { line = line (line == "" ? "" : " ") $0 }' "$st/calls"
}

read_reset
project_read "$WEEKS" "$ITEMS" Size Week 2>"$work/err"
check "a read returns 0" 0 "$?"
check "a read keeps one row per item, in the caller's shape" "81${T:=$'\t'}M${T}Wk 2
82$T-$T-" "$project_rows"
check "a read keeps the fields filter's rows" "Wk 2${T}2026-11-09" "$project_fields"
check "the ids are the named fields', in the Project's order" 5,3 "$project_ids"
check "the items are asked for those fields, every page" \
  "api $PROJECT_API/fields?per_page=100 --jq|api --paginate $PROJECT_API/items?per_page=100&fields=5,3 --jq" \
  "$(calls_of | sed 's/ --jq .*/ --jq/' | paste -sd'|' -)"
check "a read prints nothing on stderr" "" "$(cat "$work/err")"

read_reset
project_read "" "$ITEMS" Size 2>/dev/null
check "no fields filter keeps no field rows" "" "$project_fields"

read_reset
project_read "$WEEKS" "" Week 2>/dev/null
check "no items filter returns 0" 0 "$?"
check "no items filter keeps the fields filter's rows" "Wk 2${T}2026-11-09" "$project_fields"
check "no items filter never asks for the items" 0 "$(grep -c '/items' "$st/calls")"

read_reset
# shellcheck disable=SC2016 # a jq program, not shell
project_read '.[] | select(.name | IN($want[])) | .name' "$ITEMS" Week Size 2>/dev/null
check "the fields filter sees the names as \$want" "Size
Week" "$project_fields"

read_reset
touch "$st/refuse_projects"
project_read "" "$ITEMS" Size Week 2>"$work/err"
check "the proxy's 403 returns the skipped-step code" "$PROJECT_SKIPPED" "$?"
check "a refused read keeps no rows" "" "$project_rows"
[[ $(cat "$work/err") == *"(HTTP 403)"* ]]
check "a refused read shows gh's error" 0 "$?"
project_read "" "$ITEMS" Size Week 2>"$work/err"
check "a second refused read returns the skipped-step code too" "$PROJECT_SKIPPED" "$?"
check "gh's error for a refusal is shown once a script" "" "$(cat "$work/err")"
check "a refused read never asks for the items" 0 "$(grep -c '/items' "$st/calls")"
unset project_refusal_shown

read_reset
echo 'gh: Not Found (HTTP 404)' >"$st/fail_GET_${PROJECT_API//\//_}_fields"
project_read "" "$ITEMS" Size 2>"$work/err"
check "an unreadable fields list returns 1" 1 "$?"
check "an unreadable fields list says so" fields "$project_failed"
[[ $(cat "$work/err") == *"HTTP 404"* ]]
check "an unreadable fields list shows gh's error" 0 "$?"

read_reset
project_read "" "$ITEMS" Size Priority Week 2>/dev/null
check "a named field the Project lacks returns 1" 1 "$?"
check "a named field the Project lacks says so" names "$project_failed"
check "a named field the Project lacks keeps the ids found" 5,3 "$project_ids"
check "a named field the Project lacks never asks for the items" 0 "$(grep -c '/items' "$st/calls")"

read_reset
echo 'gh: Bad Gateway (HTTP 502)' >"$st/fail_GET_${PROJECT_API//\//_}_items"
project_read "" "$ITEMS" Size 2>/dev/null
check "unreadable items return 1" 1 "$?"
check "unreadable items say so" items "$project_failed"

read_reset
PROJECT_GH_TOKEN=proj project_read "" "$ITEMS" Size 2>/dev/null
check "PROJECT_GH_TOKEN reaches every Project call" "proj GET $PROJECT_API/fields|proj GET $PROJECT_API/items" \
  "$(cut -d' ' -f1-3 "$st/tokens" | paste -sd'|' -)"

printf '%d passed, %d failed\n' "$pass" "$fail"
((fail == 0))
