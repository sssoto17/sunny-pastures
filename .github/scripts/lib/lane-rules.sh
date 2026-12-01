# shellcheck shell=bash
# The lane rules for opening a PR (#544; ADR-0002, area 1, "Branch names"), in one place: the
# lanes' branch names, the label names a lane may ask for, and GitHub's title and body limits.
# Sourced by the open-pr and pr-draft workflows' steps (.github/scripts/open-pr.sh, pr-draft.sh)
# and by scripts/open-pr.sh, whose --as-admin path makes the workflow's refusals itself. It lives
# under .github/scripts because the workflows check out only that folder, from main.
# Callers bring bash 4.4+ and set -euo pipefail; nothing here exits or reaches GitHub.
# Tests: .github/scripts/tests/lane-rules.test.mjs

# <N>-<slug>, or the cloud harness's claude/<name>.
LANE_RE='^([0-9]+-[a-z0-9]+(-[a-z0-9]+)*|claude/[A-Za-z0-9._-]+)$'
PR_TITLE_MAX=256
PR_BODY_MAX=65536 # GitHub's limit

# A name of dots only is a path step (`..`), never a name: refused for branches and labels.
lane_dots_only() { [[ $1 =~ ^\.+$ ]]; }

is_lane() { [[ $1 =~ $LANE_RE ]] && ! lane_dots_only "${1#claude/}"; }

# A label name the REST paths take as one step: GET labels/.. would read the repo itself.
lane_label_ok() { [[ $1 =~ ^[A-Za-z0-9:._-]+$ ]] && ! lane_dots_only "$1"; }

# branch base title body [label...] -> nothing when the request passes, else the first refusal,
# on stdout.
lane_request_problem() {
  local head_ref=$1 base_ref=$2 pr_title=$3 pr_body=$4 l
  shift 4
  if [[ $head_ref == main ]]; then
    printf '%s' "never from main: the workflow never opens a PR from main"
  elif ! is_lane "$head_ref"; then
    printf '%s' "the branch '$head_ref' isn't a lane branch (<N>-<slug> or claude/<name>)"
  elif [[ $base_ref != main ]] && ! is_lane "$base_ref"; then
    printf '%s' "the base $base_ref isn't main or a lane branch"
  elif [[ $base_ref == "$head_ref" ]]; then
    printf '%s' "a PR can't go onto itself"
  elif [[ -z ${pr_title//[[:space:]]/} ]]; then
    printf '%s' "no title"
  elif ((${#pr_title} > PR_TITLE_MAX)); then
    printf '%s' "the title is over $PR_TITLE_MAX characters"
  elif ((${#pr_body} > PR_BODY_MAX)); then
    printf '%s' "the body is over $PR_BODY_MAX characters, GitHub's limit"
  else
    for l in "$@"; do
      lane_label_ok "$l" || { printf '%s' "$l is not a label name here"; return 0; }
    done
  fi
}
