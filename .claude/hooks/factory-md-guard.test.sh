#!/usr/bin/env bash
# shellcheck disable=SC2016 # `$(` in single quotes is text the guard must see unexpanded
# The contract between .claude/commands/factory.md and factory-self-edit-guard.sh (#769): every
# command factory.md tells the run to type that names scripts/factory or factory-route.mjs passes
# the guard in a factory run (FACTORY_RUN=1). The guard refuses such a command when it holds a
# backtick, `$(` or `<(` (ADR-0012, D13), so a reason, question or body goes in a file (#767); an
# edit to factory.md that types one inline would be refused at run time, and the run would never
# send factory-done. Read as commands: each line of a ```bash block, and each inline code span that
# starts with `scripts/factory/<script>` or `node <path>/factory-route.mjs`, with its placeholders
# (`<N>`, `<file>` …) filled in from the table below; a placeholder not in the table fails the test,
# so a new one gets a value. The fixture fixtures/factory-md-inline-reason.md shows the test fails
# when factory.md gains an inline reason with a backtick or `$(`.
# Run: bash .claude/hooks/factory-md-guard.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
hook=$here/factory-self-edit-guard.sh
md=$here/../commands/factory.md
fixture=$here/fixtures/factory-md-inline-reason.md
top=$(git -C "$here" rev-parse --show-toplevel) || exit 1
pass=0
fail=0
unset CLAUDE_CODE_REMOTE GITHUB_ACTIONS GITHUB_WORKFLOW FACTORY_RUN
work=$(mktemp -d "${TMPDIR:-/tmp}/factory-md-guard.XXXXXX")
trap 'rm -rf "$work"' EXIT

# A value for each placeholder factory.md writes, as a run would type it.
declare -A fill=(
  ['<N>']=771
  ['<n>']=771
  ['<slug>']=guard-imports
  ['<comment-file>']=/tmp/factory/comment.md
  ['<file>']=/tmp/factory/reason.md
  ['<message-file>']=/tmp/factory/commit-msg.txt
  ['<body-file>']=/tmp/factory/pr-body.md
  ['<labels>']='area:tools,bug'
  ['<r>']=1
  ['<folder>']=/tmp/factory/round-1
  ['<persona>...']='code-reviewer security-auditor'
  ['<step>']=check:task
  ['[--label review:admin]']='--label review:admin'
)

# Print each command markdown file $1 prescribes, one per line as `<fence|span><TAB><command>`,
# placeholders as written.
commands() {
  awk '
    /^[[:space:]]*```bash[[:space:]]*$/ { fence = 1; next }
    /^[[:space:]]*```/ { if (fence) { fence = 0; next } }
    fence { sub(/^[[:space:]]+/, ""); if ($0 != "" && $0 !~ /^#/) print "fence\t" $0; next }
    { prose = prose " " $0 }
    END {
      # Inline spans may wrap across lines: read the prose as one line.
      while (match(prose, /`[^`]*`/)) {
        span = substr(prose, RSTART + 1, RLENGTH - 2)
        prose = substr(prose, RSTART + RLENGTH)
        gsub(/[[:space:]]+/, " ", span)
        if (span ~ /^(scripts\/factory\/[A-Za-z0-9_.-]+|node [^ ]*factory-route\.mjs)( |$)/) print "span\t" span
      }
    }
  ' "$1"
}

# Set REPLY to command $1 with its placeholders filled in (` …` dropped); return 1 when one isn't
# in the table.
fill_in() {
  local c=${1// …/} k
  for k in "${!fill[@]}"; do c=${c//"$k"/${fill[$k]}}; done
  REPLY=$c
  [[ ! $c =~ \<[^\>]*\> ]]
}

# Run the guard on command $1 in a factory run, from the top of this work tree; 0 when it allows,
# with its stderr in err.
guard_allows() {
  local json
  json=$(jq -n --arg c "$1" --arg d "$top" \
    '{session_id: "t", cwd: $d, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {command: $c}}')
  err=$(cd "$top" && env FACTORY_RUN=1 CLAUDE_CODE_REMOTE=true CLAUDE_PROJECT_DIR="$top" \
    timeout 10 bash "$hook" <<<"$json" 2>&1 >/dev/null)
}

# Check every command of markdown file $1: count the ones refused in refused, list them in
# refused_list, the number read in seen and the scripts named in scripts.
check_md() {
  local kind cmd
  refused=0 refused_list='' seen=0 scripts=' '
  while IFS=$'\t' read -r kind cmd; do
    seen=$((seen + 1))
    if ! fill_in "$cmd"; then
      refused=$((refused + 1))
      refused_list+="  $kind: $cmd (no value for ${BASH_REMATCH[0]} in the test's table)"$'\n'
      continue
    fi
    [[ $REPLY =~ scripts/factory/([A-Za-z0-9_.-]+) ]] && scripts+="${BASH_REMATCH[1]} "
    if ! guard_allows "$REPLY"; then
      refused=$((refused + 1))
      refused_list+="  $kind: $REPLY"$'\n'"    ${err%%$'\n'*}"$'\n'
    fi
  done < <(commands "$1")
}

record() { # label ok [detail]
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n%s' "$1" "${3:-}"
  fi
}

# --- factory.md as it is: every command passes ------------------------------------------------
check_md "$md"
ok=no
((refused == 0)) && ok=ok
record "every command factory.md prescribes passes the guard ($seen read)" "$ok" "$refused_list"
# The reader itself: each script factory.md calls is read at least once, so a change that stops
# the reader finding them fails here rather than passing on nothing.
for s in finish.sh triage-stop.sh plan-comment.sh stack-up.sh review-merge.sh split-size.sh \
  revise-findings.sh; do
  ok=no
  [[ $scripts == *" $s "* ]] && ok=ok
  record "factory.md's commands include scripts/factory/$s" "$ok" "  read:$scripts"$'\n'
done
ok=no
[[ $(commands "$md") == *'factory-route.mjs done <step>'* ]] && ok=ok
record "factory.md's commands include the route CLI's done <step>" "$ok"

# --- the fixture: factory.md with an inline reason added fails ---------------------------------
cat "$md" "$fixture" >"$work/factory.md"
check_md "$work/factory.md"
ok=no
((refused == 2)) && [[ $refused_list == *'stop --reason "'* && $refused_list == *'--question "$('* ]] && ok=ok
record "factory.md with the fixture's inline reasons: both refused" "$ok" "$refused_list"

echo "factory-md-guard.test.sh: $pass passed, $fail failed"
((fail == 0))
