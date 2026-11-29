# shellcheck shell=bash
# The Sunny Pastures Project over REST (#346), sourced by issue-fields.sh, missing-fields.sh and
# today-gather.sh: the endpoints, how a field's value reads, and the one Project reader
# (project_read, #547), which tells a refused Project read apart from a failure. GitHub's REST Projects API ("Projects" in the REST reference:
# fields, items) reads and writes item field values; GraphQL isn't needed. Inventory and
# sources: docs/agents/github-rest.md. Callers bring bash 4.4+ and set -euo pipefail; nothing
# here exits. Tests: scripts/lib/project-rest.test.sh, and each caller's suite.

# shellcheck disable=SC2034 # read by the callers
PROJECT_OWNER=sssoto17
PROJECT_NUMBER=3
# shellcheck disable=SC2034
PROJECT_API=users/$PROJECT_OWNER/projectsV2/$PROJECT_NUMBER

# Exit code a script uses when it did every other part but GitHub refused the Project here
# (#346, criterion 3). The cloud GitHub proxy answers 403 for any path outside repos/<owner>/<repo>.
# shellcheck disable=SC2034
PROJECT_SKIPPED=4
# What a skip message says about the 403: it isn't always the proxy. Locally, a token without the
# `project` scope is refused too, and the fix there is the scope, not another session.
# shellcheck disable=SC2034
PROJECT_REFUSED_WHY='HTTP 403, above: the cloud proxy refuses it; locally, a token without the `project` scope is refused too, and `gh auth refresh -h github.com -s project` adds it'

# jq definitions for a REST item's field values. A single-select value is an object whose name is
# {raw, html} (the "Get an item" example); an iteration's title is read the same way; text,
# number and date values are plain. `fv(name)` is the item's value for the field of that name, or
# null.
# shellcheck disable=SC2016 # a jq program, not shell
PROJECT_JQ_DEFS='def txt: if type == "object" then (.raw // .html) else . end;
def val: if .value == null then null
  elif (.value | type) == "object" then ((.value.name // .value.title) | txt)
  else .value end;
def fv($n): ([.fields[]? | select(.name == $n) | val] | first);
def iterations: (.configuration.iterations // []) + (.configuration.completed_iterations // []) | .[];'

# The Project's calls: with PROJECT_GH_TOKEN set, gh uses it for them and nothing else (#417), so
# a workflow's Project token never reaches the issue's calls.
project_gh() { # gh args...
  if [[ -n ${PROJECT_GH_TOKEN-} ]]; then GH_TOKEN=$PROJECT_GH_TOKEN gh "$@"; else gh "$@"; fi
}

# After a failed call with gh's stderr in a file, this says whether it was GitHub (or the proxy)
# refusing access, rather than an error worth stopping for.
project_refused() { # errfile -> 0 if the failed call was refused with HTTP 403
  [[ -f $1 ]] && grep -q 'HTTP 403' "$1"
}

# The one Project reader (#547): the fields, the ids of the named ones, then every item with those
# fields' values, all pages. Callers bring only their row shapes, as jq filters run after
# PROJECT_JQ_DEFS: fields-filter over the fields list ("" for none; $want is the names, as an
# array), items-filter over each page of items ("" reads the fields alone). It sets globals, so
# call it as a command, never inside $(...):
#   project_fields  the fields filter's output
#   project_rows    the items filter's output: one row per item, in the caller's shape
#   project_ids     the named fields' ids, comma-separated, in the Project's order
#   project_failed  after a return of 1: fields (unreadable), names (a named field is missing;
#                   project_ids holds those found) or items (unreadable)
# Returns 0 when read; PROJECT_SKIPPED when GitHub refused the Project (HTTP 403); 1 otherwise.
# gh's error goes to stderr, a refusal's only once a script (project_refusal_shown), so a read
# repeated after a write doesn't show it twice. Names are plain words: no quote or backslash.
project_read() { # fields-filter items-filter name...
  local fields_filter=$1 items_filter=$2 want err out ids id_list
  shift 2
  project_fields="" project_rows="" project_ids="" project_failed=fields
  want=$(printf '"%s",' "$@")
  err=$(mktemp "${TMPDIR:-/tmp}/project-read.XXXXXX") || return 1
  if ! out=$(project_gh api "$PROJECT_API/fields?per_page=100" --jq "$PROJECT_JQ_DEFS
    [${want%,}] as \$want | ([.[] | select(.name | IN(\$want[])) | .id | tostring] | join(\",\"))
    ${fields_filter:+, ($fields_filter)}" 2>"$err"); then
    if project_refused "$err"; then
      [[ -n ${project_refusal_shown-} ]] || cat "$err" >&2
      project_refusal_shown=1
      rm -f "$err"
      return "$PROJECT_SKIPPED"
    fi
    cat "$err" >&2
    rm -f "$err"
    return 1
  fi
  rm -f "$err"
  ids=${out%%$'\n'*}
  [[ $out == *$'\n'* ]] && project_fields=${out#*$'\n'}
  project_ids=$ids
  project_failed=names
  IFS=, read -ra id_list <<<"$ids"
  [[ $ids =~ ^[0-9]+(,[0-9]+)*$ ]] && ((${#id_list[@]} == $#)) || return 1
  project_failed=items
  [[ -n $items_filter ]] || { project_failed="" && return 0; }
  project_rows=$(project_gh api --paginate "$PROJECT_API/items?per_page=100&fields=$ids" \
    --jq "$PROJECT_JQ_DEFS $items_filter") || return 1
  project_failed=""
}

# The command line that finishes a skipped step, quoted for the shell.
project_rerun() { # script args...
  local s=$1
  shift
  (($#)) && s+=$(printf ' %q' "$@")
  printf '%s' "$s"
}
