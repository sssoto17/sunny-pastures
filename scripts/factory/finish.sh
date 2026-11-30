#!/usr/bin/env bash
# The finishing step of a `/factory` run (#723; ADR-0012, sections 1 and 6): every run ends here,
# once, and this prints the run's `FACTORY` line as its last line of stdout.
#   finish.sh open <N> <N>-<slug> <body-file> [--label <name>]...
#     checks the branch, pushes it, opens its PR through scripts/open-pr.sh, so it opens as
#     sunny-factory[bot] (never `gh pr create`), sends factory-done and prints
#     `FACTORY ready: <N>-<slug>`.
#     It refuses a branch over the split size (split-size.sh, CONSTRAINTS.md "Split size"; #783):
#     a run opens no PR over it, it stops with --push.
#   finish.sh stop <reason> | finish.sh stop --reason-file <path>   [--push <N>-<slug>]
#     sends factory-done and prints `FACTORY stopped: <reason>`: the triage stop and every other.
#     --push first checks the branch as open does and pushes it, with no PR, for an attended
#     split (#783); a failed push still ends stopped, exit 1, the line saying so.
#     The file form is the one /factory uses: in a factory run the self-edit guard refuses a
#     command line that names scripts/factory and holds a backtick or `$(` (#767 review), and a
#     reason may hold either; read from a file, it passes through untouched.
# Exit codes: 0 ready, or stopped as asked; 1 a push or the PR failed (the line says
# `FACTORY stopped: …` and why), or the line is true but factory-done wasn't sent (stderr says so); 2 refused, nothing sent and no FACTORY line printed: a check
# the run can fix (a dirty tree, a commit without its trailer, bad arguments), then call it again;
# over the split size, the fix is no second open but `stop --push` (the refusal names it).
# Before anything leaves, `open` checks what the Stop hook (.claude/hooks/factory-stop-check.mjs)
# and the sweep read: a `<N>-<slug>` branch with commits past origin/main, a clean tree, and the
# trailer `Factory-Run: issue <N>` on a line of its own in every one of those commits (ADR-0012,
# section 6: the sweep counts a PR as the factory's by it), and no change under tests/acceptance/
# (D14; the self-edit guard refuses the writes, this catches one it missed). The route's recorded
# steps stay the Stop hook's to check.
# FACTORY_PUSH_WAIT (seconds, default 2) is the first pause between push tries, doubled each time.
# Tests: scripts/factory/finish.test.sh. Needs bash 4+, git and an authenticated gh.
set -uo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

usage() {
  echo "usage: scripts/factory/finish.sh open <N> <N>-<slug> <body-file> [--label <name>]..." >&2
  echo "       scripts/factory/finish.sh stop <reason> | stop --reason-file <path>  [--push <N>-<slug>]" >&2
  exit 2
}
refuse() { # message
  echo "finish: $1; nothing sent: fix it and run this again, or end with finish.sh stop" >&2
  exit 2
}

# Wakes the sweep, then prints the line last. Exit 1 when the wake didn't land or $2 says so.
end() { # line [code]
  local code=${2:-0}
  "$here/factory-done.sh" || code=1
  printf '%s\n' "$1"
  exit "$code"
}

# What the Stop hook and the sweep read, checked before anything leaves (see the header).
check_branch() { # n branch
  local n=$1 branch=$2 commits c
  [[ $branch =~ ^$n-[a-z0-9]+(-[a-z0-9]+)*$ ]] || refuse "$branch isn't a $n-<slug> branch"
  git rev-parse -q --verify "refs/heads/$branch" >/dev/null || refuse "no branch $branch"
  [[ $(git symbolic-ref -q --short HEAD) == "$branch" ]] || refuse "$branch isn't checked out here"
  [[ -z $(git status --porcelain) ]] || refuse "the tree isn't clean: commit or drop the changes"
  commits=$(git rev-list "origin/main..$branch") || refuse "can't list $branch's commits past origin/main"
  [[ -n $commits ]] || refuse "$branch has no commits past origin/main"
  for c in $commits; do
    git log -1 --format=%B "$c" | grep -qx "Factory-Run: issue $n" ||
      refuse "commit ${c:0:12} lacks the trailer line 'Factory-Run: issue $n' (amend it with
  git commit --amend --no-edit --trailer 'Factory-Run: issue $n', or for older commits
  git rebase origin/main --exec \"git commit --amend --no-edit --trailer 'Factory-Run: issue $n'\")"
  done
  # A pathspec, as factory-publish.sh checks it: a name git quotes, or a move in or out, counts.
  git diff --quiet "origin/main...$branch" -- tests/acceptance ||
    refuse "$branch changes tests/acceptance/, which a factory PR never touches (ADR-0012, D14): drop those changes"
}

push() { # branch -> 0 pushed, 1 every try failed
  local wait=${FACTORY_PUSH_WAIT:-2} try
  for try in 1 2 3 4; do
    git push -q -u origin "$1" && return 0
    ((try == 4)) || sleep "$wait"
    wait=$((wait * 2))
  done
  return 1
}

if [[ ${1:-} == stop ]]; then
  if [[ ${2:-} == --reason-file ]]; then
    (($# >= 3)) && [[ -f $3 && -r $3 ]] || usage
    reason=$(cat -- "$3")
    shift 3
  else
    (($# >= 2)) || usage
    reason=$2
    shift 2
  fi
  keep=''
  if (($#)); then
    (($# == 2)) && [[ $1 == --push ]] || usage
    keep=$2
  fi
  reason=$(tr -s '[:space:]' ' ' <<<"$reason")
  reason=${reason# } reason=${reason% }
  [[ -n $reason ]] || usage
  if [[ -n $keep ]]; then
    [[ $keep =~ ^([1-9][0-9]*)- ]] || refuse "$keep isn't a <N>-<slug> branch"
    check_branch "${BASH_REMATCH[1]}" "$keep"
    push "$keep" || end "FACTORY stopped: $reason (and git push of $keep failed after 4 tries)" 1
    echo "finish: $keep is pushed, with no PR, for an attended split" >&2
  fi
  end "FACTORY stopped: $reason"
fi

[[ ${1:-} == open ]] && (($# >= 4)) || usage
n=$2 branch=$3 body=$4
shift 4
labels=()
while (($#)); do
  [[ $1 == --label && $# -ge 2 ]] || usage
  labels+=(--label "$2")
  shift 2
done
[[ $n =~ ^[1-9][0-9]*$ ]] || usage
[[ -r $body ]] || usage
check_branch "$n" "$branch"
size=$("$here/split-size.sh" 2>&1)
case $? in
  0) ;;
  1) refuse "$branch is over the split size ($size). A run opens no PR over it: end with
  finish.sh stop --reason-file <file> --push $branch, the reason 'over the split size: <n> lines; cut: <the plan's boundary>'" ;;
  *) refuse "split-size.sh can't measure $branch: $size" ;;
esac

push "$branch" || end "FACTORY stopped: git push of $branch failed after 4 tries" 1

pr=$("$here/../open-pr.sh" ${labels[@]+"${labels[@]}"} "$branch" "$body") ||
  end "FACTORY stopped: scripts/open-pr.sh failed for $branch (its stderr names the run)" 1
# open-pr.sh prints the PR's number alone; anything else is no PR, whatever its exit code.
[[ $pr =~ ^[1-9][0-9]*$ ]] ||
  end "FACTORY stopped: scripts/open-pr.sh printed no PR number for $branch" 1
echo "finish: $branch is PR #$pr" >&2
end "FACTORY ready: $branch"
