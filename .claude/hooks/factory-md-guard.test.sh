#!/usr/bin/env bash
# shellcheck disable=SC2016 # `$(` in single quotes is text the guard must see unexpanded
# The contract between .claude/commands/factory.md and factory-self-edit-guard.sh (#769): every
# command factory.md tells the run to type that names scripts/factory or factory-route.mjs passes
# the guard in a factory run (FACTORY_RUN=1). The guard refuses such a command when it holds a
# backtick, `$(` or `<(` (ADR-0012, D13), so a reason, question or body goes in a file (#767); an
# edit to factory.md that types one inline would be refused at run time, and the run would never
# send factory-done. Read as commands (commands() below): the lines of fenced blocks and the inline
# code spans that name a scripts/factory script or the route CLI, with their placeholders (`<N>`,
# `<file>` …) filled in from the table below; a placeholder not in the table fails the test, so a
# new one gets a value. The fixture fixtures/factory-md-inline-reason.md shows the test fails when
# factory.md gains an inline reason with a backtick or `$(`, in a fence or in prose.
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
  ['<body-p1>']=/tmp/factory/pr-body-1.md
  ['<body-p2>...']=/tmp/factory/pr-body-2.md
  ['<body-top>']=/tmp/factory/pr-body-top.md
  ['[--label <branch>=review:admin]']='--label 771-guard-imports-p1=review:admin'
  ['<the part below>']=771-guard-imports-p1
  ['<the part>']=771-guard-imports-p2
  ['<labels>']='area:tools,bug'
  ['<r>']=1
  ['<folder>']=/tmp/factory/round-1
  ['<persona>...']='code-reviewer security-auditor'
  ['<step>']=check:task
  ['[--label review:admin]']='--label review:admin'
)

# Print each command markdown file $1 prescribes, one per line as `<fence|span><TAB><command>`,
# placeholders as written. A fenced block of any language (or none) counts: in a shell fence
# (bash, sh, shell, zsh, console) every line, elsewhere each line that names a script; a line
# ending in `\` joins the next. An inline span counts when it names a scripts/factory script or the
# route CLI anywhere in it (`bash scripts/factory/x.sh`, `FOO=1 …`), whatever its backtick run
# (``a `b` c`` included, the one way prose carries a backtick). Spans may wrap across lines.
commands() {
  awk '
    function names(s) { return s ~ /scripts\/factory\/[A-Za-z0-9_.-]+|factory-route\.mjs [a-z]/ }
    /^[[:space:]]*```/ {
      if (fence) { fence = 0; next }
      fence = 1
      shell = $0 ~ /^[[:space:]]*```(bash|sh|shell|zsh|console)[[:space:]]*$/
      next
    }
    fence {
      line = $0
      sub(/^[[:space:]]+/, "", line)
      if (line ~ /\\$/) { held = held substr(line, 1, length(line) - 1) " "; next }
      line = held line
      held = ""
      if (line != "" && line !~ /^#/ && (shell || names(line))) print "fence\t" line
      next
    }
    { prose = prose " " $0 }
    END {
      while (match(prose, /`+/)) {
        tick = substr(prose, RSTART, RLENGTH)
        prose = substr(prose, RSTART + RLENGTH)
        # The span ends at the next run of exactly as many backticks.
        end = 0
        rest = prose
        while (match(rest, /`+/)) {
          if (RLENGTH == length(tick)) { end = consumed + RSTART; break }
          consumed += RSTART + RLENGTH - 1
          rest = substr(rest, RSTART + RLENGTH)
        }
        consumed = 0
        if (!end) continue
        span = substr(prose, 1, end - 1)
        prose = substr(prose, end + length(tick))
        gsub(/[[:space:]]+/, " ", span)
        sub(/^ /, "", span)
        sub(/ $/, "", span)
        if (names(span)) print "span\t" span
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
  refused=0 refused_d13=0 refused_list='' seen=0 scripts=' '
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
      [[ $err == *'(ADR-0012, D13)'* ]] && refused_d13=$((refused_d13 + 1))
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
# Each of the fixture's four is refused, by the guard's D13 refusal (not a placeholder gap): a
# fenced and a prose backtick reason, an inline `$(` question, and a `sh` fence.
((refused == 4 && refused_d13 == 4)) &&
  [[ $refused_list == *'needs `pnpm db:start`'* && $refused_list == *'needs `pnpm test`'* &&
    $refused_list == *'--question "$('* && $refused_list == *'bash scripts/factory/finish.sh'* ]] && ok=ok
record "factory.md with the fixture's inline reasons: all four refused for D13" "$ok" "$refused_list"

echo "factory-md-guard.test.sh: $pass passed, $fail failed"
((fail == 0))
