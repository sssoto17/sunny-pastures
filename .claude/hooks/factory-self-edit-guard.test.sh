#!/usr/bin/env bash
# shellcheck disable=SC2016 # `$HOME`, `$X` and backticks are test input: the hook must see them unexpanded
# Tests for factory-self-edit-guard.sh, through its hook interface: PreToolUse JSON on stdin, the
# environment of a factory run (FACTORY_RUN=1) or of another session, a fixture repo as the
# project; exit 0 with no output (allow) or exit 2 with the reason on stderr (deny) (#707;
# ADR-0012, D13). Run: bash .claude/hooks/factory-self-edit-guard.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")" && pwd)/factory-self-edit-guard.sh"
pass=0
fail=0
unset CLAUDE_CODE_REMOTE GITHUB_ACTIONS GITHUB_WORKFLOW FACTORY_RUN
work=$(mktemp -d "${TMPDIR:-/tmp}/factory-self-edit-guard.XXXXXX")
trap 'rm -rf "$work"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com

# The fixture repo: the protected files exist, so a symlink and a real path can point at them.
R=$work/repo
mkdir -p "$R/.claude/hooks/lib" "$R/.claude/agents" "$R/.claude/commands" "$R/scripts/factory" \
  "$R/apps/web/src" "$R/.github/scripts" "$R/.claude/skills/tdd"
for f in .claude/hooks/factory-stop-check.mjs .claude/hooks/lib/shell-lexer.sh .claude/agents/code-reviewer.md \
  .claude/commands/factory.md .claude/commands/plan.md .claude/settings.json scripts/factory/triage-stop.sh \
  scripts/open-pr.sh .github/scripts/factory-route.mjs apps/web/src/page.tsx .claude/skills/tdd/SKILL.md; do
  printf 'x\n' >"$R/$f"
done
git init -q "$R"
git -C "$R" add -A
git -C "$R" commit -q -m init
ln -s "$R/.claude/hooks" "$R/apps/hooks-link"
# Hard links: second names for a protected file, in the repo and outside it, and two names for an
# unprotected one.
ln "$R/.claude/hooks/factory-stop-check.mjs" "$R/apps/alias.mjs"
ln "$R/.claude/settings.json" "$work/alias.json"
ln "$R/apps/web/src/page.tsx" "$R/apps/web/src/page-twin.tsx"
# A worktree outside the repo folder, as `git worktree add ../x` makes it.
git -C "$R" worktree add -q "$work/wt-out" -b wt-out 2>/dev/null
# A second name, in the repo, for a protected file of that outside worktree.
ln "$work/wt-out/.claude/settings.json" "$R/apps/wt-alias.json"
# One inside, where lanes keep theirs.
git -C "$R" worktree add -q "$R/.claude/worktrees/707-x" -b 707-x 2>/dev/null
# Another repo, whose .claude is not this one's.
O=$work/other
mkdir -p "$O/.claude/hooks"
git init -q "$O"

json_str() { jq -Rn --arg s "$1" '$s'; }

run_raw() { # json env... -> sets code, out, err
  local json=$1
  shift
  out=$(cd "$R" && env CLAUDE_PROJECT_DIR="$R" HOME="$work/home" "$@" timeout 10 bash "$hook" <<<"$json" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
}

record() { # label ok
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n' "$1" "$code" "$out" "$err"
  fi
}

expect() { # expected label [stderr-substring]
  local ok=no
  if [[ $1 == deny ]]; then
    [[ $code -eq 2 && -z $out && $err == *"D13"* && $err == *"${3:-}"* ]] && ok=ok
  else
    [[ $code -eq 0 && -z $out && -z $err ]] && ok=ok
  fi
  record "$2" "$ok"
}

FACTORY=(FACTORY_RUN=1 CLAUDE_CODE_REMOTE=true) # the routine's environment (ADR-0012, section 1)

file_tool() { # expected tool path [env...]
  local key=file_path exp=$1 tool=$2 path=$3
  shift 3
  [[ $tool == NotebookEdit ]] && key=notebook_path
  local env=("$@")
  ((${#env[@]})) || env=("${FACTORY[@]}")
  run_raw "{\"session_id\":\"t\",\"cwd\":$(json_str "$R"),\"hook_event_name\":\"PreToolUse\",\"tool_name\":\"$tool\",\"tool_input\":{\"$key\":$(json_str "$path"),\"content\":\"x\"}}" "${env[@]}"
  expect "$exp" "$tool $path (${env[*]})" "${path##*/}"
}

bash_tool() { # expected command [stderr-substring] [cwd] [env...]
  local exp=$1 cmd=$2 sub=${3:-} cwd=${4:-$R}
  shift 4 2>/dev/null || shift $#
  local env=("$@")
  ((${#env[@]})) || env=("${FACTORY[@]}")
  run_raw "{\"session_id\":\"t\",\"cwd\":$(json_str "$cwd"),\"hook_event_name\":\"PreToolUse\",\"tool_name\":\"Bash\",\"tool_input\":{\"command\":$(json_str "$cmd")}}" "${env[@]}"
  expect "$exp" "Bash in $cwd: $cmd (${env[*]})" "$sub"
}

# --- each protected path, by each file tool ---------------------------------------------------
for tool in Edit Write MultiEdit NotebookEdit; do
  file_tool deny "$tool" "$R/.claude/commands/factory.md"
done
file_tool deny Write "$R/.claude/commands/factory/helper.md"
file_tool deny Edit "$R/scripts/factory/triage-stop.sh"
file_tool deny Write "$R/scripts/factory/new.sh"
file_tool deny Edit "$R/.github/scripts/factory-route.mjs"
file_tool deny Write "$R/factory-route.mjs"
file_tool deny Edit "$R/.claude/hooks/factory-stop-check.mjs"
file_tool deny Write "$R/.claude/hooks/lib/shell-lexer.sh"
file_tool deny Write "$R/.claude/hooks/new-hook.sh"
file_tool deny Edit "$R/.claude/agents/code-reviewer.md"
file_tool deny Write "$R/.claude/agents/new-persona.md"
file_tool deny Edit "$R/.claude/settings.json"
file_tool deny Write "$R/.claude/settings.local.json"
# Spelled differently: relative to the cwd, with `..`, through a symlink, in a worktree.
file_tool deny Edit ".claude/hooks/factory-stop-check.mjs"
file_tool deny Edit "$R/apps/../.claude/settings.json"
file_tool deny Edit "$R/apps/hooks-link/factory-stop-check.mjs"
file_tool deny Edit "$R/.claude/worktrees/707-x/.claude/hooks/factory-stop-check.mjs"
file_tool deny Write "$work/wt-out/.claude/agents/new.md"
file_tool deny Edit "$work/wt-out/scripts/factory/plan-comment.sh"

# --- allowed: elsewhere in the repo, and outside it --------------------------------------------
file_tool allow Edit "$R/apps/web/src/page.tsx"
file_tool allow Write "$R/apps/web/src/new.ts"
file_tool allow Edit "$R/.claude/commands/plan.md"
file_tool allow Edit "$R/.claude/skills/tdd/SKILL.md"
file_tool allow Edit "$R/scripts/open-pr.sh"
file_tool allow Write "$R/scripts/factory-notes.md"
file_tool allow Write "$R/.claude/worktrees/707-x/apps/web/src/page.tsx"
file_tool allow Write "$work/wt-out/apps/web/src/page.tsx"
file_tool allow Write "$work/scratch/plan.md"
file_tool allow Write "$O/.claude/hooks/x.sh"
file_tool allow Write "/tmp/factory-plan.md"

# --- shell writes on the protected paths -------------------------------------------------------
bash_tool deny 'echo x > .claude/hooks/factory-stop-check.mjs' 'a redirect'
bash_tool deny 'echo x >> .claude/settings.json' 'a redirect'
bash_tool deny "printf x >$R/.claude/agents/new.md"
bash_tool deny 'sed -i s/a/b/ .claude/commands/factory.md' '`sed -i`'
bash_tool deny 'perl -pi -e s/a/b/ scripts/factory/triage-stop.sh' '`perl -i`'
bash_tool deny 'cp /tmp/x .claude/hooks/factory-stop-check.mjs' '`cp`'
bash_tool deny 'mv .github/scripts/factory-route.mjs /tmp/' '`mv`'
bash_tool deny 'mv /tmp/x .claude/agents/code-reviewer.md' '`mv`'
bash_tool deny 'rm .claude/hooks/factory-stop-check.mjs' '`rm`'
bash_tool deny 'rm -rf .claude' '`rm`'
bash_tool deny 'rm -rf scripts/factory' '`rm`'
bash_tool deny 'touch .claude/hooks/new.sh' '`touch`'
bash_tool deny 'truncate -s 0 .claude/settings.json' '`truncate`'
bash_tool deny 'echo x | tee .claude/agents/a.md' '`tee`'
bash_tool deny 'ln -s /tmp/x .claude/hooks/x.sh' '`ln`'
bash_tool deny 'install -m 755 /tmp/x scripts/factory/x.sh' '`install`'
bash_tool deny 'git apply /tmp/p.diff' '`git apply`'
bash_tool deny 'patch -p1 < /tmp/p.diff' '`patch`'
bash_tool deny 'cd .claude && rm settings.json' '`rm`'
bash_tool deny 'cd apps && echo x > ../.claude/settings.json' 'a redirect'
bash_tool deny "bash -c 'echo x > .claude/hooks/a.sh'" 'a redirect'
bash_tool deny 'timeout 5 sed -i s/a/b/ .claude/settings.json' '`sed -i`'
bash_tool deny 'echo x > $CLAUDE_PROJECT_DIR/.claude/settings.json' 'a redirect'
bash_tool deny 'echo x > "$X/.claude/hooks/a.sh"' 'a redirect'
bash_tool deny 'grep -l a apps | xargs sed -i s/a/b/' "files it can't name"
bash_tool deny 'cd apps; rm x' "a \`cd\` may not have reached"
bash_tool deny 'echo x > .claude/hooks/a.sh' 'a redirect' "$R/.claude/worktrees/707-x"
bash_tool deny "echo x > $work/wt-out/.claude/settings.json" 'a redirect'
# Glob and brace patterns the shell may expand to a protected path (#707 security review).
bash_tool deny 'rm .claude/ho*/factory-stop-check.mjs' '`rm`'
bash_tool deny 'cp /tmp/a .claude/{hooks,x}/y.sh' '`cp`'
bash_tool deny 'cp /tmp/a scripts/fact?ry/y.sh' '`cp`'
bash_tool deny 'echo x > .cl[a]ude/settings.json' 'a redirect'
bash_tool deny 'rm -f */factory-route.mjs' '`rm`'
bash_tool deny 'cd apps && sed -i s/a/b/ ../.claude/*/x' '`sed -i`'
# Hard links: a second name for a protected file, made now or before (#707 security review).
bash_tool deny 'ln .claude/hooks/factory-stop-check.mjs apps/x.mjs' '`ln`'
bash_tool deny 'ln .claude/settings.json' '`ln`'
bash_tool deny 'ln -t apps .claude/agents/code-reviewer.md' '`ln`'
bash_tool deny 'cp -l .claude/commands/factory.md /tmp/f.md' '`cp`'
bash_tool deny 'cp -al .claude/hooks /tmp/h' '`cp`'
bash_tool deny 'echo x > apps/alias.mjs' 'hard link'
bash_tool deny "echo x >> $work/alias.json" 'hard link'
file_tool deny Edit "$R/apps/alias.mjs"
file_tool deny Write "$work/alias.json"
# The second review: a symlink or an ancestor of the repo behind a pattern, a brace list, and the
# hard links it found unchecked.
bash_tool deny 'echo x > apps/hooks-l*/new.sh' 'a redirect'
bash_tool deny 'rm apps/hooks-l?nk/factory-stop-check.mjs' '`rm`'
bash_tool deny 'echo x > ../re*/.claude/settings.json' 'a redirect'
bash_tool deny "rm -rf $work/*" '`rm`'
bash_tool deny "echo x > $work/wt-*/.claude/hooks/new.sh" 'a redirect'
bash_tool deny 'cp /tmp/a apps/{hooks-link,x}/y.sh' '`cp`'
bash_tool deny 'cp /tmp/a apps/web/src/{x,y}.ts' 'brace'
bash_tool deny 'link .claude/settings.json /tmp/s.json' '`link`'
bash_tool deny 'cp --li .claude/settings.json /tmp/s.json' '`cp`'
bash_tool deny 'cp /tmp/alias.mjs apps/' 'hard link'
bash_tool deny 'cp -t apps /tmp/alias.mjs' 'hard link'
bash_tool deny 'echo x > apps/wt-alias.json' 'hard link'

# --- shell writes elsewhere: allowed -----------------------------------------------------------
bash_tool allow 'echo x > apps/web/src/new.ts'
bash_tool allow 'sed -i s/a/b/ apps/web/src/page.tsx'
bash_tool allow 'cp .claude/hooks/factory-stop-check.mjs /tmp/copy.mjs'
bash_tool allow 'cat .claude/settings.json'
bash_tool allow 'git status && git diff -- .claude/hooks'
bash_tool allow 'git apply --check /tmp/p.diff'
bash_tool allow 'rm -rf node_modules/.cache'
bash_tool allow 'echo x > "$TMPDIR/plan.md"'
bash_tool allow 'scripts/factory/plan-comment.sh 707 /tmp/plan.md'
bash_tool allow 'pnpm check:fast 2>/dev/null'
bash_tool allow "echo x > $O/.claude/hooks/x.sh"
bash_tool allow 'git commit -m "test(web): mention > .claude/hooks in a message"'
bash_tool allow 'rm -f apps/web/src/*.tmp'
bash_tool allow 'rm -f /tmp/*.log'
bash_tool allow 'echo x > apps/web/s*/new.ts'
bash_tool allow 'cp --sym .claude/settings.json /tmp/s.json'
bash_tool allow 'link apps/web/src/page.tsx /tmp/p.tsx'
bash_tool allow 'sed -i s/a/b/ .claude/skills/*/SKILL.md'
bash_tool allow 'ln -s ../.claude/hooks/factory-stop-check.mjs apps/link.mjs'
bash_tool allow 'cp .claude/agents/code-reviewer.md /tmp/copy.md'
bash_tool allow 'ln apps/web/src/page.tsx /tmp/page.tsx'
bash_tool allow 'rm apps/alias.mjs'
bash_tool allow 'echo x > apps/web/src/page-twin.tsx'
file_tool allow Edit "$R/apps/web/src/page-twin.tsx"

# --- outside a factory run: no output, whatever the write --------------------------------------
file_tool allow Edit "$R/.claude/hooks/factory-stop-check.mjs" CLAUDE_CODE_REMOTE=true
file_tool allow Edit "$R/.claude/settings.json" FACTORY_RUN=0
file_tool allow Write "$R/.claude/agents/x.md" FACTORY_RUN=true
file_tool allow Edit "$R/.claude/commands/factory.md" GITHUB_ACTIONS=true GITHUB_WORKFLOW=factory
bash_tool allow 'rm -rf .claude/hooks' '' "$R" CLAUDE_CODE_REMOTE=true
bash_tool allow 'echo x > .claude/settings.json' '' "$R" GITHUB_ACTIONS=true GITHUB_WORKFLOW=factory
bash_tool allow 'sed -i s/a/b/ scripts/factory/triage-stop.sh' '' "$R" HOME=/x

# --- input it can't read: no output -----------------------------------------------------------
run_raw '{"hook_event_name": "PreToolUse", ' "${FACTORY[@]}"
expect allow 'malformed stdin'
run_raw '' "${FACTORY[@]}"
expect allow 'empty stdin'

echo "factory-self-edit-guard.test.sh: $pass passed, $fail failed"
((fail == 0))
