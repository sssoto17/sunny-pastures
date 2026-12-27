#!/usr/bin/env bash
# The finishing step of a `/factory` run (#723; ADR-0012, sections 1 and 6): every run ends here,
# once, and this prints the run's `FACTORY` line as its last line of stdout.
#   finish.sh open <N> <N>-<slug> <body-file> [--label <name>]...
#     checks the branch, pushes it, opens its PR through scripts/open-pr.sh, so it opens as
#     sunny-factory[bot] (never `gh pr create`), sends factory-done and prints
#     `FACTORY ready: <N>-<slug>`.
#     It refuses a branch over the split size (split-size.sh, CONSTRAINTS.md "Split size"; #783):
#     that work is a stack, or a stop with --push when it can't be cut.
#   finish.sh stack <N> <N>-<slug> <body-file>... [--label [<branch>=]<name>]...
#     opens the run's work as a stack (#1113; ADR-0012, section 9): the lower parts are the local
#     branches <N>-<slug>-p1, -p2 and so on, the top part <N>-<slug> itself, with one body file
#     each, bottom first. It checks the branch as open does, then every part: built on the one
#     below with commits of its own and no merge, under the split size, its route's steps recorded
#     at its tip, `Closes #N` in the top part's body alone and `Part of #N` in the others. Then
#     scripts/stack.sh open pushes and opens them, factory-done is sent and it prints
#     `FACTORY ready: <N>-<slug>`.
#   finish.sh revise <PR> <N>-<slug> <comment-file> [--label <name>]...
#     a revise run's end (D11; #711): checks the branch as a PR run's (below), pushes it, posts the
#     one plain PR comment that maps each finding to its commit, adds the labels, sends
#     factory-done and prints `FACTORY ready: <N>-<slug>`. No thread reply, resolve or review.
#     For a PR in a stack (#1113), <N>-<slug> is the stack's top part and every open part is
#     checked: built on the one below, each part that moved with its route's steps recorded.
#     scripts/stack.sh update then pushes the parts that moved, each with a lease on origin's head.
#   finish.sh conflict <PR> <N>-<slug>
#     a conflict run's end (D12; #711): checks the branch as a PR run's and that origin/main is
#     merged in, pushes it, sends factory-done and prints `FACTORY merged: <N>-<slug>`.
#     For a PR in a stack, <N>-<slug> is the top part: every part is rebased onto origin/main and
#     checked as revise checks one, but for the recorded steps, which a conflict run has none of;
#     scripts/stack.sh update pushes them.
#   finish.sh cap <PR> <comment-file>
#     a revise run past the 2 CI-reviewer fix rounds (D7; #711): adds review:admin, posts the one
#     comment naming the findings, sends factory-done and prints `FACTORY stopped: …` (the cap).
#   A PR run's branch is the open PR's own head, opened by sunny-factory[bot], checked out and
#   clean. Its new commits, past the PR's head on origin, each carry `Factory-Run: revise <PR>` or
#   `Factory-Run: conflict <PR>`, and that head is an ancestor of the new one: a PR run never
#   rewrites history, so it never rebases and never force-pushes, and the push is a plain one.
#   A stack is the exception: its parts above a fix are rebased onto it, and all of them onto main
#   for a conflict.
#   finish.sh stop <reason> | finish.sh stop --reason-file <path>   [--push <N>-<slug> | --pr <PR>]
#     sends factory-done and prints `FACTORY stopped: <reason>`: the triage stop and every other.
#     --push first checks the branch as open does and pushes it, with no PR, for an attended
#     split (#783); a failed push still ends stopped, exit 1, the line saying so.
#     --pr, a revise or conflict run's stop (#820): first posts the stop on PR <PR> as one plain
#     comment and records it in the plan comment of the PR branch's issue (plan-comment.sh --stop),
#     so a stop is never silent on the PR. Both quote the reason as text in a fence, cut at 500
#     characters, with token-shaped strings (GitHub, Supabase, JWT, `sk-`, a Bearer value),
#     `<name>key=`-style values and passwords in URLs masked. A revise or conflict push that fails
#     posts its stop the same way. A PR that isn't the factory's open one (merged meanwhile) gets nothing; a failed
#     read or post still ends stopped, exit 1, the line saying what wasn't posted.
#     The file form is the one /factory uses: in a factory run the self-edit guard refuses a
#     command line that names scripts/factory and holds a backtick or `$(` (#767 review), and a
#     reason may hold either; read from a file, it passes through untouched.
# Exit codes: 0 ready, merged, or stopped as asked; 1 a push or the PR failed, or a stop's PR
# comment or plan edit did (the line says `FACTORY stopped: …` and why), or the line is true but
# factory-done wasn't sent (stderr says so); 2 refused, nothing sent and no FACTORY line printed: a check
# the run can fix (a dirty tree, a commit without its trailer, bad arguments), then call it again;
# over the split size, the fix is no second open but `stack` or `stop --push` (the refusal names
# both).
# Before anything leaves, `open` checks what the Stop hook (.claude/hooks/factory-stop-check.mjs)
# and the sweep read: a `<N>-<slug>` branch with commits past origin/main, a clean tree, and the
# trailer `Factory-Run: issue <N>` on a line of its own in every one of those commits (ADR-0012,
# section 6: the sweep counts a PR as the factory's by it), and no change under tests/acceptance/
# (D14; the self-edit guard refuses the writes, this catches one it missed). The route's recorded
# steps stay the Stop hook's to check, but for a stack's parts: the hook reads the top branch only.
# FACTORY_PUSH_WAIT (seconds, default 2) is the first pause between push tries, doubled each time.
# Tests: scripts/factory/finish.test.sh. Needs bash 4+, git and an authenticated gh.
set -uo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=sssoto17/sunny-pastures
P=repos/$REPO
FOOTER=$'---\n_Generated by [Claude Code](https://claude.ai/code)_'

usage() {
  echo "usage: scripts/factory/finish.sh open <N> <N>-<slug> <body-file> [--label <name>]..." >&2
  echo "       scripts/factory/finish.sh stack <N> <N>-<slug> <body-file>... [--label [<branch>=]<name>]..." >&2
  echo "       scripts/factory/finish.sh revise <PR> <N>-<slug> <comment-file> [--label <name>]..." >&2
  echo "       scripts/factory/finish.sh conflict <PR> <N>-<slug>" >&2
  echo "       scripts/factory/finish.sh cap <PR> <comment-file>" >&2
  echo "       scripts/factory/finish.sh stop <reason> | stop --reason-file <path>  [--push <N>-<slug> | --pr <PR>]" >&2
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
  check_checkout "$branch"
  commits=$(git rev-list "origin/main..$branch") || refuse "can't list $branch's commits past origin/main"
  [[ -n $commits ]] || refuse "$branch has no commits past origin/main"
  for c in $commits; do
    git log -1 --format=%B "$c" | grep -qx "Factory-Run: issue $n" ||
      refuse "commit ${c:0:12} lacks the trailer line 'Factory-Run: issue $n' (amend it with
  git commit --amend --no-edit --trailer 'Factory-Run: issue $n', or for older commits
  git rebase origin/main --exec \"git commit --amend --no-edit --trailer 'Factory-Run: issue $n'\")"
  done
  check_acceptance "$branch"
}

check_checkout() { # branch
  [[ $(git symbolic-ref -q --short HEAD) == "$1" ]] || refuse "$1 isn't checked out here"
  [[ -z $(git status --porcelain) ]] || refuse "the tree isn't clean: commit or drop the changes"
}

# A pathspec, so a name git quotes, or a move in or out, counts.
check_acceptance() { # branch
  git diff --quiet "origin/main...$1" -- tests/acceptance ||
    refuse "$1 changes tests/acceptance/, which a factory PR never touches (ADR-0012, D14): drop those changes"
}

# A PR run's branch (see the header): the PR's own head, and history only ever added to. Sets
# `conflicted` when GitHub reads the PR as unmergeable. main is fetched first, so the checks
# against origin/main read it as it is now.
check_pr_branch() { # pr branch
  local pr=$1 branch=$2 pull c
  [[ $branch =~ ^[1-9][0-9]*-[a-z0-9]+(-[a-z0-9]+)*$ ]] || refuse "$branch isn't a <N>-<slug> branch"
  pull=$(gh api "$P/pulls/$pr" --jq '[.state, .head.ref, .user.login, .mergeable] | map(tostring) | join(" ")') ||
    refuse "can't read PR #$pr"
  [[ ${pull% *} == "open $branch sunny-factory[bot]" ]] ||
    refuse "PR #$pr isn't an open sunny-factory[bot] PR from $branch (read: $pull)"
  conflicted=0
  [[ $pull == *" false" ]] && conflicted=1
  check_checkout "$branch"
  git fetch -q origin main || refuse "can't fetch main from origin"
  git fetch -q origin "refs/heads/$branch" || refuse "can't fetch $branch from origin"
  git merge-base --is-ancestor FETCH_HEAD HEAD ||
    refuse "$branch no longer holds PR #$pr's head $(git rev-parse --short FETCH_HEAD): a PR run never
  rewrites history. Never rebase or force-push: start again from origin's $branch and merge"
  [[ -n $(git rev-list FETCH_HEAD..HEAD) ]] || refuse "$branch has no commits past PR #$pr's head"
  # The run's own commits: main's, merged in, carry none.
  own=$(git rev-list HEAD ^FETCH_HEAD ^origin/main)
  for c in $own; do
    git log -1 --format=%B "$c" | grep -qEx "Factory-Run: (revise|conflict) $pr" ||
      refuse "commit ${c:0:12} lacks the trailer line 'Factory-Run: revise $pr' (or conflict $pr)"
  done
  check_acceptance HEAD
}

# --- stacks (#1113) -------------------------------------------------------------------------------
# Each part, bottom first: built on the one below, with commits of its own and no merge commit
# (GitHub's restack stops on one, #315).
check_chain() { # branch...
  local below=origin/main b
  for b in "$@"; do
    [[ $below == origin/main ]] || git merge-base --is-ancestor "$below" "$b" ||
      refuse "$b isn't built on $below: carry it up with git rebase --update-refs $below <the top part>"
    [[ -n $(git rev-list -n1 "$below..$b") ]] || refuse "$b has no commits of its own past $below"
    [[ -z $(git rev-list --merges -n1 "$below..$b") ]] ||
      refuse "$b holds a merge commit, which a stack can't: rebase it with git rebase --update-refs"
    check_acceptance "$b"
    below=$b
  done
}

check_steps() { # branch below : the part's route, from its own diff, is recorded at its tip
  local missing
  missing=$(node "$here/../../.github/scripts/factory-route.mjs" missing "$1" "$2" 2>&1) ||
    refuse "$1 isn't checked on its own:"$'\n'"$missing"
}

# The open parts of a PR's stack, bottom first, in `part_prs` and `part_heads`; one or none when it
# is in no stack.
read_stack() { # pr
  local stack rows num head
  part_prs=() part_heads=()
  stack=$(node "$here/../../.github/scripts/stack-base-guard.mjs" --stack-of "$REPO" "$1") ||
    refuse "can't read PR #$1's stack"
  rows=$(jq -r '.parts // [] | .[] | select(.state == "open") | "\(.number) \(.head.ref)"' <<<"$stack") ||
    refuse "can't read PR #$1's stack"
  while read -r num head; do
    [[ -z $num ]] || { part_prs+=("$num"); part_heads+=("$head"); }
  done <<<"$rows"
}

# A PR run's stack: every part checked out from origin, and either the fixes in the part that breaks
# with the parts above carried up (revise), or every part carried onto main (conflict). stack.sh
# update itself refuses a part that lost commits of origin's.
check_stack_run() { # mode pr branch
  local mode=$1 pr=$2 branch=$3 n pull b c below=origin/main moved=0 refs=()
  [[ $branch =~ ^([1-9][0-9]*)-[a-z0-9]+(-[a-z0-9]+)*$ ]] || refuse "$branch isn't a <N>-<slug> branch"
  n=${BASH_REMATCH[1]}
  [[ ${part_heads[-1]} == "$branch" ]] ||
    refuse "PR #$pr is in a stack, and a stack's run ends on its top part, ${part_heads[-1]}, not $branch"
  pull=$(gh api "$P/pulls/$pr" --jq '[.state, .user.login] | join(" ")') || refuse "can't read PR #$pr"
  [[ $pull == "open sunny-factory[bot]" ]] || refuse "PR #$pr isn't an open sunny-factory[bot] PR (read: $pull)"
  check_checkout "$branch"
  for b in "${part_heads[@]}"; do
    [[ $b =~ ^$n-[a-z0-9]+(-[a-z0-9]+)*$ ]] || refuse "the stack's part $b isn't a branch of #$n"
    git rev-parse -q --verify "refs/heads/$b" >/dev/null || refuse "no local branch $b: git switch $b first"
    refs+=("+refs/heads/$b:refs/remotes/origin/$b")
  done
  git fetch -q origin main "${refs[@]}" || refuse "can't fetch the stack's parts from origin"
  check_chain "${part_heads[@]}"
  for c in $(git rev-list "origin/main..$branch"); do
    grep -qEx "Factory-Run: (issue $n|(revise|conflict) [1-9][0-9]*)" <<<"$(git log -1 --format=%B "$c")" ||
      refuse "commit ${c:0:12} lacks a Factory-Run trailer line, such as 'Factory-Run: $mode $pr'"
  done
  if [[ $mode == conflict ]]; then
    git merge-base --is-ancestor origin/main "${part_heads[0]}" ||
      refuse "the stack isn't on origin/main: git rebase --update-refs origin/main $branch, resolve each conflict in its part"
    [[ $(git rev-parse "refs/heads/$branch") != "$(git rev-parse "refs/remotes/origin/$branch")" ]] ||
      refuse "$branch is what origin has: there is nothing to push"
    return
  fi
  # The round revise-findings.sh counts from. A rebase gives old rounds new ids, so count them.
  (($(revise_commits "$pr" "$branch") > $(revise_commits "$pr" "origin/$branch"))) ||
    refuse "no new commit of this round carries 'Factory-Run: revise $pr'"
  for b in "${part_heads[@]}"; do
    [[ $(git rev-parse "refs/heads/$b") == "$(git rev-parse "refs/remotes/origin/$b")" ]] || moved=1
    ((moved)) && check_steps "$b" "$below"
    below=$b
  done
}

revise_commits() { # pr rev -> how many commits past origin/main carry the round's trailer
  git log --format=%B "origin/main..$2" | grep -cx "Factory-Run: revise $1"
}

# stack.sh reuses what an earlier try pushed and opened, so a failure is tried once more. Its exit 2
# is a refusal with nothing pushed.
run_stack() { # args... -> 0 done, 1 both tries failed
  local try code
  for try in 1 2; do
    "$here/../stack.sh" "$@" >&2
    code=$?
    ((code != 2)) || refuse "scripts/stack.sh $1 refused (its reason is above)"
    ((code == 0)) && return 0
  done
  return 1
}

# Posts a file as one plain comment on the PR, the footer last (the repo's GitHub rule).
comment() { # pr file -> 0 posted
  local text
  text=$(cat -- "$2") || return 1
  [[ $text == *"$FOOTER" ]] || text="$text"$'\n\n'"$FOOTER"
  gh api "$P/issues/$1/comments" -f body="$text" --silent
}

# The stop's reason as the comments quote it (#820): text in a fence longer than any backtick run
# in it, so no Markdown, link or mention renders; cut at 500 characters; and what looks like a
# secret masked, since a reason may quote a command or its output. The FACTORY line keeps it whole.
quote_reason() { # reason -> the fenced block
  local r fence='```'
  r=$(sed -E -e 's/(gh[pousr]_|github_pat_)[A-Za-z0-9_]{16,}/<hidden>/g' \
    -e 's/sk-[A-Za-z0-9_-]{16,}/<hidden>/g' \
    -e 's/sb_(secret|publishable)_[A-Za-z0-9_-]{8,}/<hidden>/g' \
    -e 's/([Bb]earer) [^[:space:]]+/\1 <hidden>/g' \
    -e 's/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/<hidden>/g' \
    -e 's#://[^/@[:space:]]+@#://<hidden>@#g' \
    -e 's/([A-Za-z0-9_]*([Kk][Ee][Yy]|[Tt][Oo][Kk][Ee][Nn]|[Ss][Ee][Cc][Rr][Ee][Tt]|[Pp][Aa][Ss][Ss]([Ww][Oo][Rr][Dd])?|PAT))=[^[:space:]]+/\1=<hidden>/g' <<<"$1")
  ((${#r} <= 500)) || r="${r:0:500}…"
  while [[ $r == *"$fence"* ]]; do fence+='`'; done
  printf '%s\n%s\n%s\n' "${fence}text" "FACTORY stopped: $r" "$fence"
}

# stop --pr: the stop on the PR, then in its issue's plan comment. Sets `unposted` to what failed.
post_stop() { # pr reason [what it pushed] -> 0 posted, or nothing to post on; 1 with `unposted` set
  local pr=$1 pull n block file
  local re='^open ([1-9][0-9]*)-[a-z0-9]+(-[a-z0-9]+)* sunny-factory\[bot\]$'
  pull=$(gh api "$P/pulls/$pr" --jq '[.state, .head.ref, .user.login] | join(" ")') || {
    unposted="PR #$pr couldn't be read, so nothing was posted"
    return 1
  }
  if [[ ! $pull =~ $re ]]; then
    echo "finish: PR #$pr isn't an open sunny-factory[bot] PR from a <N>-<slug> branch (read: $pull): nothing posted" >&2
    return 0
  fi
  n=${BASH_REMATCH[1]}
  block=$(quote_reason "$2")
  file=$(mktemp "${TMPDIR:-/tmp}/finish-stop.XXXXXX") || {
    unposted="no temp file, so nothing was posted"
    return 1
  }
  printf '%s\n\n%s\n\n%s\n' "The factory's run on PR #$pr stopped${3:- and pushed nothing}. Its reason, as text:" \
    "$block" "The plan comment on #$n records it under **Last stop**." >"$file"
  comment "$pr" "$file" || unposted="the comment on PR #$pr failed"
  if [[ -z $unposted ]]; then
    printf '%s\n\n%s\n' "**Last stop** (PR #$pr):" "$block" >"$file"
    "$here/plan-comment.sh" "$n" --stop "$file" >&2 || unposted="the plan comment on #$n failed"
  fi
  rm -f "$file"
  [[ -z $unposted ]]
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
  keep='' on=''
  if (($#)); then
    (($# == 2)) || usage
    case $1 in
      --push) keep=$2 ;;
      --pr) [[ $2 =~ ^[1-9][0-9]*$ ]] || usage; on=$2 ;;
      *) usage ;;
    esac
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
  unposted=''
  [[ -n $on ]] && ! post_stop "$on" "$reason" && end "FACTORY stopped: $reason (and $unposted)" 1
  end "FACTORY stopped: $reason"
fi

if [[ ${1:-} == revise || ${1:-} == conflict ]]; then
  mode=$1
  [[ ${2:-} =~ ^[1-9][0-9]*$ ]] || usage
  pr=$2 branch=${3:-}
  if [[ $mode == conflict ]]; then
    (($# == 3)) || usage
  else
    (($# >= 4)) && [[ -f $4 && -r $4 ]] || usage
    note=$4
    shift 4
    labels=()
    while (($#)); do
      [[ $1 == --label && $# -ge 2 ]] || usage
      labels+=("$2")
      shift 2
    done
  fi
  read_stack "$pr"
  stacked=0
  ((${#part_prs[@]} < 2)) || stacked=1
  if ((stacked)); then
    check_stack_run "$mode" "$pr" "$branch"
    if ! run_stack update "$pr"; then
      why="scripts/stack.sh update of PR #$pr's stack failed twice (its stderr says why)" unposted=''
      post_stop "$pr" "$why" "; parts of its stack may be pushed or left as drafts" || why="$why (and $unposted)"
      end "FACTORY stopped: $why" 1
    fi
  else
    # Sets `conflicted` (GitHub reads the PR as unmergeable) and `own` (the run's own commits),
    # read below.
    check_pr_branch "$pr" "$branch"
  fi
  # A conflict run, and a revise run on a PR in conflict (D12: one run), merge main in.
  if ((!stacked)) && { [[ $mode == conflict ]] || ((conflicted)); }; then
    git merge-base --is-ancestor origin/main HEAD ||
      refuse "origin/main isn't merged into $branch: git merge origin/main, resolve, commit"
  fi
  # The round revise-findings.sh counts from: at least one commit says revise.
  if [[ $mode == revise ]] && ((!stacked)); then
    marked=0
    for c in $own; do
      git log -1 --format=%B "$c" | grep -qx "Factory-Run: revise $pr" && marked=1
    done
    ((marked)) || refuse "no commit of this round carries 'Factory-Run: revise $pr'"
  fi
  if ((!stacked)) && ! push "$branch"; then
    why="git push of $branch failed after 4 tries" unposted=''
    post_stop "$pr" "$why" || why="$why (and $unposted)"
    end "FACTORY stopped: $why" 1
  fi
  [[ $mode == conflict ]] && end "FACTORY merged: $branch"
  # The labels before the comment, so a run again after a failed label posts no second comment.
  for l in ${labels[@]+"${labels[@]}"}; do
    gh api "$P/issues/$pr/labels" -f "labels[]=$l" --silent ||
      end "FACTORY stopped: pushed $branch, but adding $l to PR #$pr failed" 1
  done
  comment "$pr" "$note" || end "FACTORY stopped: pushed $branch, but the comment on PR #$pr failed" 1
  end "FACTORY ready: $branch"
fi

if [[ ${1:-} == cap ]]; then
  (($# == 3)) && [[ $2 =~ ^[1-9][0-9]*$ && -f $3 && -r $3 ]] || usage
  # The same PR as the other endings act on: open, and opened by sunny-factory[bot].
  pull=$(gh api "$P/pulls/$2" --jq '[.state, .user.login] | join(" ")') || refuse "can't read PR #$2"
  [[ $pull == "open sunny-factory[bot]" ]] || refuse "PR #$2 isn't an open sunny-factory[bot] PR (read: $pull)"
  why="PR #$2 is past the 2 CI-reviewer fix rounds (D7): review:admin"
  gh api "$P/issues/$2/labels" -f "labels[]=review:admin" --silent ||
    end "FACTORY stopped: $why, but adding the label failed" 1
  comment "$2" "$3" || end "FACTORY stopped: $why, but the comment failed" 1
  end "FACTORY stopped: $why"
fi

if [[ ${1:-} == stack ]]; then
  (($# >= 4)) && [[ $2 =~ ^[1-9][0-9]*$ ]] || usage
  n=$2 branch=$3
  shift 3
  bodies=() labels=() parts=()
  while (($#)) && [[ $1 != --label ]]; do
    [[ -f $1 && -r $1 ]] || usage
    bodies+=("$1")
    shift
  done
  while (($#)); do
    [[ $1 == --label && $# -ge 2 ]] || usage
    labels+=(--label "$2")
    shift 2
  done
  check_branch "$n" "$branch"
  while git rev-parse -q --verify "refs/heads/$branch-p$((${#parts[@]} + 1))" >/dev/null; do
    parts+=("$branch-p$((${#parts[@]} + 1))")
  done
  ((${#parts[@]})) || refuse "no lower part: git branch $branch-p1 <the first part's last commit>, and so on"
  parts+=("$branch")
  ((${#bodies[@]} == ${#parts[@]})) ||
    refuse "${#parts[@]} parts (${parts[*]}) and ${#bodies[@]} body files: give one for each, bottom first"
  check_chain "${parts[@]}"
  specs=() below=origin/main
  for i in "${!parts[@]}"; do
    b=${parts[i]}
    closes=$(grep -Eic "(close[sd]?|fix(e[sd])?|resolve[sd]?):? +#$n([^0-9]|$)" "${bodies[i]}")
    if [[ $b == "$branch" ]]; then
      ((closes)) || refuse "the top part's body has no 'Closes #$n' line"
    else
      ((!closes)) || refuse "$b's body closes #$n, which only the top part does: say 'Part of #$n'"
      grep -Eq "Part of #$n([^0-9]|$)" "${bodies[i]}" || refuse "$b's body has no 'Part of #$n' line"
    fi
    size=$("$here/split-size.sh" "$below" "$b" 2>&1) ||
      refuse "$b is over the split size or can't be measured ($size). Cut it at a commit, or end with
  finish.sh stop --reason-file <file> --push $branch"
    check_steps "$b" "$below"
    specs+=("$b=${bodies[i]}") below=$b
  done
  if ! run_stack open ${labels[@]+"${labels[@]}"} "${specs[@]}"; then
    why="scripts/stack.sh open failed twice for $branch (its stderr says why)" unposted=''
    # With a part open the issue moves to factory:review, so the stop is said on that PR.
    pr=$(gh api "$P/pulls?head=${REPO%%/*}:${parts[0]}&state=open" --jq '.[0].number // empty') || pr=''
    [[ -z $pr ]] || post_stop "$pr" "$why" " with only some of the stack's parts open or ready" ||
      why="$why (and $unposted)"
    end "FACTORY stopped: $why" 1
  fi
  end "FACTORY ready: $branch"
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
  1) refuse "$branch is over the split size ($size). Open it as a stack with finish.sh stack, or,
  when a part can't be cut to size or pass alone, end with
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
