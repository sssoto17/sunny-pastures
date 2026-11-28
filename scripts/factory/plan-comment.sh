#!/usr/bin/env bash
# Writes the run's plan and todo into the issue's one `**Factory plan**` comment (#707;
# ADR-0012, D6), never into git. The first call creates the comment; every later call edits that
# comment in place by its id and creates none, so an issue never holds two of the factory's own.
# `/factory` calls it when the plan is made and again as the todo, the rounds and the Report move
# (#723 writes its todo and round count through it).
# Its own comment is the first one that starts `**Factory plan**` and is by the owner, a member or
# a collaborator: the routine acts as the admin, and the repo is public, so a stranger's comment
# that looks like the plan is never edited (factory-prompt.md trusts the same authors). When the
# comments can't be read, it stops before writing, so a failed read never makes a second comment.
# The body comes from a file, or stdin with `-`; `**Factory plan**` is put first when it isn't.
# REST only (`gh api`): the cloud proxy refuses GraphQL, and the routine runs in the cloud.
# Usage: scripts/factory/plan-comment.sh <N> <body-file|->
# Prints `plan comment <id> created` or `plan comment <id> updated`.
# Tests: scripts/factory/plan-comment.test.sh. Needs bash 4+, jq and an authenticated gh.
set -uo pipefail

P=repos/sssoto17/sunny-pastures
MARK='**Factory plan**'

usage() {
  echo "usage: scripts/factory/plan-comment.sh <issue number> <body-file|->" >&2
  exit 2
}

(($# == 2)) || usage
n=$1 src=$2
[[ $n =~ ^[1-9][0-9]*$ ]] || usage
if [[ $src == - ]]; then
  plan=$(cat)
else
  [[ -f $src ]] || usage
  plan=$(cat -- "$src")
fi
[[ -n ${plan//[[:space:]]/} ]] || usage
[[ $plan == "$MARK"* ]] || plan="$MARK"$'\n\n'"$plan"

tmp=$(mktemp "${TMPDIR:-/tmp}/plan-comment.XXXXXX") || exit 1
trap 'rm -f "$tmp"' EXIT
printf '%s\n' "$plan" >"$tmp"

ids=$(gh api --paginate "$P/issues/$n/comments?per_page=100" \
  --jq ".[] | select((.author_association | IN(\"OWNER\", \"MEMBER\", \"COLLABORATOR\"))
    and (.body | startswith(\"$MARK\"))) | .id") || {
  echo "plan-comment: couldn't read issue #$n's comments; wrote nothing" >&2
  exit 1
}
id=${ids%%$'\n'*}

if [[ -n $id ]]; then
  gh api -X PATCH "$P/issues/comments/$id" -F body=@"$tmp" --silent || {
    echo "plan-comment: couldn't edit comment $id on #$n" >&2
    exit 1
  }
  echo "plan comment $id updated"
else
  id=$(gh api "$P/issues/$n/comments" -F body=@"$tmp" --jq .id) || {
    echo "plan-comment: couldn't create the plan comment on #$n" >&2
    exit 1
  }
  echo "plan comment $id created"
fi
