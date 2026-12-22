#!/usr/bin/env bash
# The admin's sign-off on a whole stack in one go: removes `review:admin` from each part of the
# stack that holds <pr> (or from <pr> alone, outside a stack), after one look and one yes. That
# removal is the sign-off `guard / code-owned` reads (ADR-0002, area 2, "Solo-admin approvals");
# the reviewer bot's approval already meets main's count, so no GitHub approval is given. It never
# merges.
# For the admin's own terminal only. GitHub can't tell a session on the admin's account from the
# admin, so this refuses an agent session or a CI job, and anything without a terminal to answer
# from; .claude/settings.json denies it to agents too.
# A part is left alone when the bot hasn't approved it, when it's a draft, or when its head moved
# after it was listed: the yes covers only what was on screen.
# Tests: scripts/approve-stack.test.sh. Needs bash 4+, jq, node and an authenticated gh.
set -euo pipefail
shopt -s inherit_errexit

REPO=sssoto17/sunny-pastures
P=repos/$REPO
ADMIN=sssoto17 LABEL=review:admin GUARD="guard / code-owned" BOT="sunny-reviewer[bot]"
STACK_OF=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../.github/scripts/stack-base-guard.mjs # the one stack reader (#1167)
WAIT=${APPROVE_STACK_TIMEOUT:-180} POLL=${APPROVE_STACK_POLL:-5}

usage() {
  cat >&2 <<'USAGE'
usage: pnpm stack:approve <pr>   (or: scripts/approve-stack.sh <pr>)

  Lists every open part of the stack that holds <pr>: title, link, the reviewer bot's verdict,
  checks, and the body's "Decisions to approve". Asks once, then removes review:admin from each
  held part the bot has approved, and waits for `guard / code-owned` to pass on it. A PR outside a
  stack is handled the same way, alone. Run it in your own terminal: it refuses agent sessions.
  APPROVE_STACK_TIMEOUT (seconds, default 180) bounds the wait.
Exit codes: 0 no part is held any more; 1 a part is still held, or a gh command failed;
2 refused or answered no, nothing removed.
USAGE
}

die() { # code message
  printf 'approve-stack: %s\n' "$2" >&2
  exit "$1"
}

case ${1:-} in -h | --help) usage; exit 0 ;; esac
(($# == 1)) || { usage; exit 2; }
[[ $1 =~ ^[1-9][0-9]*$ ]] || die 2 "not a PR number: $1"

for v in CLAUDECODE CLAUDE_CODE_REMOTE AI_AGENT GITHUB_ACTIONS; do
  [[ -z ${!v:-} ]] || die 2 "$v is set, so this is an agent session or a CI job: only the admin signs off, in their own terminal"
done
[[ -t 0 && -t 1 ]] || die 2 "no terminal to show the parts and read the answer: run it in your own"
login=$(gh api user --jq .login) || die 1 "can't read which account gh uses"
[[ ${login,,} == "$ADMIN" ]] || die 2 "gh is signed in as $login: only $ADMIN's removal is a sign-off"

# Titles and bodies come from agents: no control or invisible characters reach the terminal.
CLEAN='def clean: gsub("[\\x{00}-\\x{08}\\x{0b}-\\x{1f}\\x{7f}-\\x{9f}\\p{Cf}]"; "");'

guard_status() { # sha -> "<id> <state> <description>" of the guard's newest status, or nothing
  gh api "$P/commits/$1/status?per_page=100" \
    --jq "$CLEAN"'[.statuses[] | select(.context == "'"$GUARD"'")] | max_by(.id) // empty
      | "\(.id) \(.state) \(.description // "" | clean)"'
}

# `main` dismisses stale approvals, so a review still APPROVED counts for the head as it is now.
verdict_of() { # pr -> the bot's last verdict, or NONE
  gh api --paginate "$P/pulls/$1/reviews?per_page=100" --jq '.[] | select(.user.login == "'"$BOT"'"
    and (.state | IN("APPROVED", "CHANGES_REQUESTED", "DISMISSED"))) | .state' | tail -n 1 | grep . || echo NONE
}

# Each check's latest run, without the guard's own, which is red until the sign-off.
checks_of() { # sha -> "12 passing, 1 pending, failing: a, b"
  gh api --paginate "$P/commits/$1/check-runs?per_page=100" --jq '.check_runs[] | {id, name, status, conclusion}' |
    jq -rs --arg guard "$GUARD" "$CLEAN"'
      [group_by(.name)[] | select(.[0].name != $guard) | sort_by(.id) | (map(select(.conclusion != "cancelled")) | last) // last] as $r
      | [$r[] | select(.status != "completed")] as $wait
      | [$r[] | select(.status == "completed" and (.conclusion | IN("success", "skipped", "neutral") | not)) | .name | clean] as $bad
      | "\(($r | length) - ($wait | length) - ($bad | length)) passing"
        + (if ($wait | length) > 0 then ", \($wait | length) pending" else "" end)
        + (if ($bad | length) > 0 then ", failing: \($bad | join(", "))" else "" end)'
}

decisions_in() { # body on stdin -> its "Decisions to approve" section, indented
  awk '/^```/ { fence = !fence }
    !fence && /^##? / { on = tolower($0) ~ /^##? +decisions to approve/; next }
    on && (NF || seen) { seen = 1; print "      " $0 }'
}

# --- list ---------------------------------------------------------------------------------------
gh api "$P/pulls/$1" --silent || die 1 "can't read PR #$1"
stack=$(node "$STACK_OF" --stack-of "$REPO" "$1") || die 1 "can't read the stacks for PR #$1"
mapfile -t parts < <(jq -r --argjson n "$1" 'if . then .parts[] | select(.state == "open") | .number else $n end' <<<"$stack")
((${#parts[@]})) || die 2 "the stack of #$1 has no open part"

ready=() left=() # to sign off; held, but skipped
declare -A head_of
for i in "${!parts[@]}"; do
  n=${parts[i]}
  pr=$(gh api "$P/pulls/$n" --jq "$CLEAN"'{state, draft, sha: .head.sha, conflict: (.mergeable_state == "dirty"), url: .html_url, title: (.title | clean),
    body: (.body // "" | clean), held: any(.labels[]; .name == "'"$LABEL"'")}') || die 1 "can't read PR #$n"
  [[ $(jq -r .state <<<"$pr") == open ]] || die 2 "#$n isn't open"
  sha=$(jq -r .sha <<<"$pr") verdict=$(verdict_of "$n") checks=$(checks_of "$sha")
  head_of[$n]=$sha
  if [[ $(jq -r .held <<<"$pr") != true ]]; then
    plan="no $LABEL: nothing to sign off"
  elif [[ $(jq -r .draft <<<"$pr") == true ]]; then
    plan="SKIPPED: a draft" left+=("$n")
  elif [[ $verdict != APPROVED ]]; then
    plan="SKIPPED: $BOT hasn't approved it" left+=("$n")
  else
    plan="to sign off" ready+=("$n")
  fi
  printf '\n%s/%s #%s %s\n    %s\n    head %s; review: %s; checks: %s\n    %s\n' $((i + 1)) "${#parts[@]}" "$n" \
    "$(jq -r .title <<<"$pr")" "$(jq -r .url <<<"$pr")" "${sha:0:7}" "$verdict" "$checks" "$plan"
  [[ $(jq -r .conflict <<<"$pr") != true ]] ||
    echo "    CONFLICTS with its base: the rebase that fixes it brings $LABEL back"
  decisions=$(jq -r .body <<<"$pr" | decisions_in)
  [[ -z $decisions ]] || printf '    Decisions to approve:\n%s\n' "$decisions"
done
echo

if ((${#ready[@]} == 0)); then
  ((${#left[@]} == 0)) || die 1 "nothing to sign off yet; still held: ${left[*]/#/#}"
  echo "No part carries $LABEL: nothing to sign off."
  exit 0
fi

# --- ask, then sign off ---------------------------------------------------------------------------
answer=""
read -r -p "Sign off ${ready[*]/#/#}? A signed-off PR can merge once its checks pass. [y/N] " answer || true
[[ ${answer,,} == y || ${answer,,} == yes ]] || die 2 "nothing removed"

signed=()
declare -A status_before
for n in "${ready[@]}"; do
  now=$(gh api "$P/pulls/$n" --jq '"\(.state) \(.draft) \(.head.sha)"') || now=unread
  if [[ $now != "open false ${head_of[$n]}" ]]; then
    echo "#$n changed after it was listed: skipped, run this again to see it" >&2
    left+=("$n")
    continue
  fi
  if ! before=$(guard_status "${head_of[$n]}"); then # without it, the old hold would read as a new one
    echo "#$n: can't read $GUARD, so its label stays on" >&2
    left+=("$n")
    continue
  fi
  status_before[$n]=${before%% *}
  if gh api -X DELETE "$P/issues/$n/labels/${LABEL/:/%3A}" --silent; then
    signed+=("$n")
  else
    echo "#$n: GitHub refused to remove $LABEL" >&2
    left+=("$n")
  fi
done

# The guard writes a new status on the head either way: success, or a failure that puts the label
# back and says why. An older status is the hold from before the sign-off.
waiting=(${signed[@]+"${signed[@]}"}) start=$SECONDS
((${#waiting[@]} == 0)) || echo "Waiting for $GUARD on ${waiting[*]/#/#}..."
while ((${#waiting[@]})); do
  still=()
  for n in "${waiting[@]}"; do
    status=$(guard_status "${head_of[$n]}") || status="" # one failed read waits
    read -r id state why <<<"$status"
    if [[ -z $id || $id == "${status_before[$n]}" || $state == pending ]]; then
      still+=("$n")
    elif [[ $state == success ]]; then
      echo "#$n signed off"
    else
      echo "#$n: $GUARD still holds it: $why" >&2
      left+=("$n")
    fi
  done
  waiting=(${still[@]+"${still[@]}"})
  ((${#waiting[@]})) || break
  ((SECONDS - start < WAIT)) ||
    die 1 "after $WAIT s $GUARD hasn't answered on ${waiting[*]/#/#}: the label is off, so look at the check on the PR"
  sleep "$POLL"
done
((${#left[@]} == 0)) || die 1 "still held: ${left[*]/#/#}"
