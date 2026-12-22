#!/usr/bin/env bash
# shellcheck disable=SC2016 # `$HOME`, `$X` and backticks are test input: the hook must see them unexpanded
# Tests for factory-self-edit-guard.sh, through its hook interface: PreToolUse JSON on stdin, the
# environment of a factory run (FACTORY_RUN=1) or of another session, a fixture repo as the
# project; exit 0 with no output (allow) or exit 2 with the reason on stderr (deny) (#707;
# ADR-0012, D13; tests/acceptance/, #773, D14). Run: bash .claude/hooks/factory-self-edit-guard.test.sh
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
  "$R/apps/web/src" "$R/.github/scripts" "$R/.claude/skills/tdd" "$R/tests/acceptance" "$R/tests/unit"
for f in .claude/hooks/factory-stop-check.mjs .claude/hooks/lib/shell-lexer.sh .claude/agents/code-reviewer.md \
  .claude/commands/factory.md .claude/commands/plan.md .claude/settings.json scripts/factory/triage-stop.sh \
  scripts/open-pr.sh .github/scripts/factory-route.mjs apps/web/src/page.tsx .claude/skills/tdd/SKILL.md \
  tests/acceptance/game.test.ts tests/unit/x.test.ts; do
  printf 'x\n' >"$R/$f"
done
# The rules a run reads (#829), and the rule files left writable. A run's skills live in .agents/
# and .claude/skills/<name> links to them, as the `skills` installer lays them out.
mkdir -p "$R/docs/adr" "$R/docs/agents" "$R/.agents/skills/code-review-and-quality" \
  "$R/.agents/skills/code-review/agents" "$R/.agents/references"
for f in .github/factory-prompt.md .github/pull_request_template.md .github/CODEOWNERS .github/review-prompt.md \
  docs/adr/0012-factory-as-a-routed-routine.md docs/adr/0001-x.md docs/agents/code-style.md AGENTS.md \
  CONSTRAINTS.md REVIEW.md .agents/skills/code-review-and-quality/SKILL.md .agents/skills/code-review/SKILL.md \
  .agents/skills/code-review/agents/spec.md .agents/references/definition-of-done.md; do
  printf 'x\n' >"$R/$f"
done
ln -s ../../.agents/skills/code-review-and-quality "$R/.claude/skills/code-review-and-quality"
ln -s ../../.agents/skills/code-review "$R/.claude/skills/code-review"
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

# The decision a refusal names: D13 for the run's own files, D14 for tests/acceptance/.
rule=D13
expect() { # expected label [stderr-substring]
  local ok=no
  if [[ $1 == deny ]]; then
    [[ $code -eq 2 && -z $out && $err == *"$rule"* && $err == *"${3:-}"* ]] && ok=ok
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

# What the route CLI and the review merge load, and the vendored /plan and /build that /factory
# runs (#771). plan.md was allowed before #771: the admin chose to protect it (30 Nov 2026).
file_tool deny Edit "$R/.claude/commands/plan.md"
file_tool deny Write "$R/.claude/commands/build.md"
file_tool deny Edit "$R/.github/scripts/diff.mjs"
file_tool deny Write "$R/.github/scripts/factory-review.mjs"
file_tool deny Edit "$R/.github/scripts/stack-base-guard.mjs"
file_tool deny Edit "$R/.claude/worktrees/707-x/.github/scripts/diff.mjs"

# The rules a run reads (#829; admin, 1 and 5 Dec 2026): .github/factory-prompt.md, which /factory
# reads as rules, the other files /factory and it name as rules, and the skills the run invokes,
# also through their .claude/skills/ links.
for tool in Edit Write MultiEdit; do
  file_tool deny "$tool" "$R/.github/factory-prompt.md"
done
file_tool deny Edit ".github/factory-prompt.md"
file_tool deny Edit "$R/apps/../.github/factory-prompt.md"
file_tool deny Edit "$R/.claude/worktrees/707-x/.github/factory-prompt.md"
file_tool deny Write "$work/wt-out/.github/factory-prompt.md"
file_tool deny Edit "$R/.github/pull_request_template.md"
file_tool deny Edit "$R/.github/CODEOWNERS"
file_tool deny Edit "$R/docs/adr/0012-factory-as-a-routed-routine.md"
file_tool deny Edit "$R/.claude/skills/code-review-and-quality/SKILL.md"
file_tool deny Write "$R/.agents/skills/code-review/agents/spec.md"
file_tool deny Write "$R/.agents/skills/planning-and-task-breakdown/SKILL.md"
file_tool deny Write "$R/.claude/skills/test-driven-development/SKILL.md"
file_tool deny Edit "$R/.agents/references/definition-of-done.md"
# Left writable (the PR of #829 says why): the lane rules an issue may change, held for the admin
# by code-owner review, and the rest of .github, docs/adr and the skills.
file_tool allow Edit "$R/AGENTS.md"
file_tool allow Edit "$R/CONSTRAINTS.md"
file_tool allow Edit "$R/REVIEW.md"
file_tool allow Edit "$R/docs/agents/code-style.md"
file_tool allow Edit "$R/docs/adr/0001-x.md"
file_tool allow Write "$R/docs/adr/0042-new.md"
file_tool allow Edit "$R/.github/review-prompt.md"
file_tool allow Write "$R/.agents/skills/tdd/SKILL.md"
file_tool allow Write "$R/.claude/skills/impeccable/scripts/impeccable"

# --- allowed: elsewhere in the repo, and outside it --------------------------------------------
file_tool allow Edit "$R/apps/web/src/page.tsx"
file_tool allow Write "$R/apps/web/src/new.ts"
file_tool allow Edit "$R/.claude/commands/other.md"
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

# The third review: option prefixes, and patterns a shell expands its own way.
bash_tool deny 'cp --target-dir=apps/hooks-link /tmp/x.sh' '`cp`'
bash_tool deny 'rm apps/**/x.mjs' 'shells expand'
# The fourth review: an abbreviated option the program reads as a flag, not as taking a value.
bash_tool deny 'cp --o /tmp/x apps/hooks-link/y.sh' '`cp`'
# A read that runs a command through its environment, or writes a log under a long-option prefix.
bash_tool deny 'GIT_EXTERNAL_DIFF=/tmp/x.sh git diff -- .claude/hooks' 'assignment'
bash_tool deny 'env GIT_PAGER=/tmp/x.sh git log -- .claude/hooks' '`env`'
bash_tool deny 'LESSOPEN="|/tmp/x.sh %s" less .claude/settings.json' 'assignment'
bash_tool deny 'RIPGREP_CONFIG_PATH=/tmp/rc rg x .claude/hooks' 'assignment'
bash_tool deny 'less --log=.claude/settings.json apps/web/src/page.tsx' '`less`'
bash_tool deny 'GIT_PAGER=/tmp/x.sh; git log -- .claude/hooks' 'assignment'
bash_tool deny 'cd apps && LESSOPEN=x && cat ../.claude/settings.json' 'assignment'
bash_tool deny 'if true; then GIT_PAGER=/tmp/x.sh; fi; git log -- .claude/hooks' 'assignment'
bash_tool deny 'for f in a; do LESSOPEN=x; done; cat .claude/settings.json' 'assignment'
bash_tool deny '! GIT_PAGER=/tmp/x.sh; git log -- .claude/hooks' 'assignment'
bash_tool deny 'PATH+=:/tmp/bin; git log -- .claude/hooks' 'assignment'
bash_tool deny 'A[0]=x; cat .claude/settings.json' 'assignment'
bash_tool allow 'grep -n "X=1" .claude/settings.json; grep -e A=b .claude/hooks/x'
bash_tool allow 'git log --format=%h -- .claude/hooks; grep -c "then X=1" .claude/settings.json'
# `$'…'`: `\'` doesn't end it, so text after it is still read as commands; a character escape
# that spells a path is refused.
bash_tool deny "cat \$'\\'' ; rm .claude/hooks/x ; : '" '`rm`'
bash_tool deny "cat \$'\\'' ; GIT_EXTERNAL_DIFF=/tmp/x git diff -- .claude/hooks ; : '" 'assignment'
bash_tool deny "rm \$'.claude/\\x68ooks/x'" 'character escape'
bash_tool deny "echo x > \$'scripts/\\146actory/x.sh'" 'character escape'
bash_tool allow "printf \$'a\\tb\\n' > apps/web/src/x.txt"
bash_tool allow "grep \$'\\t' apps/web/src/page.tsx"
bash_tool deny 'less -k /tmp/keys .claude/settings.json' '`less`'
bash_tool deny "less '+|x' .claude/settings.json" '`less`'
bash_tool deny 'git diff --ext-diff -- .claude/hooks' '`git`'
bash_tool deny 'git log -p --textconv -- .claude/settings.json' '`git`'
bash_tool allow 'git log --format=%h -- .claude/hooks && grep -e a=b .claude/settings.json'

# A write target behind a variable or a substitution whose text names no protected path (#748):
# refused unless it is $TMPDIR followed by fixed text.
bash_tool deny 'D=.claude; rm $D/hooks/x' 'behind a variable'
bash_tool deny 'D=.claude; echo x > "$D/hooks/a"' 'behind a variable'
bash_tool deny 'c=.claude && echo x > $c/hooks/a' 'behind a variable'
bash_tool deny 'f=hooks; cp /tmp/x .claude/$f/a.sh' '`cp`'
bash_tool deny 'echo x > apps/web/$f' 'behind a variable'
bash_tool deny "echo x > $R/apps/\$f" 'behind a variable'
bash_tool deny 'echo x > "$(echo .cl)aude/settings.json"' 'behind a variable'
bash_tool deny 'touch `printf .claude`/hooks/x' 'behind a variable'
bash_tool deny 'echo x > ${D}' 'behind a variable'
bash_tool deny 'T=.claude; TMPDIR=$T; echo x > "$TMPDIR/hooks/a"' 'behind a variable'
bash_tool deny 'export TMPDIR=.claude; echo x > "$TMPDIR/hooks/a"' 'behind a variable'
bash_tool deny 'echo x > "$TMPDIR/../x"' 'behind a variable'
bash_tool deny 'echo x > ${TMPDIR:-.claude}/hooks/a' 'behind a variable'
bash_tool deny 'echo x > /$f' 'behind a variable'
bash_tool deny "echo x > $work/\$f" 'behind a variable'
bash_tool deny "echo x > $work/wt-out/\$f" 'behind a variable'
bash_tool deny 'f=../../x; echo x > /var/tmp/$f' 'behind a variable'
bash_tool deny 'f=../x; echo x > "$TMPDIR/$f"' 'behind a variable'
bash_tool deny 'echo x > /tmp/factory-$f.log' 'behind a variable'
# Only $TMPDIR followed by fixed text passes: a variable after a folder outside the repo can climb
# out of it with a `..` built from pieces (#748 security review).
bash_tool deny 'x=.; echo x > /var/tmp/$x$x/x' 'behind a variable'
bash_tool deny 'f=.; echo x > "$TMPDIR/$f$f/x"' 'behind a variable'
bash_tool deny 'echo x > "$TMPDIR/$f"' 'behind a variable'
bash_tool deny 'f=605; echo x > "$TMPDIR/plan-$f.md"' 'behind a variable'
bash_tool deny 'echo x > /var/tmp/factory-$f.log' 'behind a variable'
bash_tool deny "echo x > $work/scratch/\$f.md" 'behind a variable'
bash_tool deny 'for f in a b; do echo "$f" > /var/tmp/out-$f; done' 'behind a variable'
bash_tool deny 'echo x > "$TMPDIR/x$(echo y)"' 'behind a variable'
bash_tool allow 'echo x > "$TMPDIR/x"'
bash_tool allow 'echo x > ${TMPDIR}/plan/x.md'
bash_tool allow 'cp apps/web/src/page.tsx "$TMPDIR/"'
bash_tool deny 'f=605; echo x > "$TMPDIR/plan-605.md" && cat "$TMPDIR/plan-$f.md"' 'behind a variable'
bash_tool allow 'echo x > "$TMPDIR/plan-605.md" && cat "$TMPDIR/plan-605.md"'
bash_tool allow 'echo x > /var/tmp/factory-605.log'
# After a leading variable the guard expands (#748 spec review).
bash_tool deny 'D=.claude; echo x > $PWD/$D/hooks/a' 'behind a variable'
bash_tool deny 'D=.claude; echo x > "$CLAUDE_PROJECT_DIR/$D/hooks/a"' 'behind a variable'
bash_tool deny 'D=hooks; echo x > ${PWD}/.claude/$D/a' 'a redirect'
bash_tool deny "D=.claude; rm -r \$HOME/../..$R/\$D" 'behind a variable'
bash_tool deny "D=.claude; rm -r \$PWD/\$D" 'behind a variable'
bash_tool deny 'echo x > ~/$f' 'behind a variable'
bash_tool deny 'echo x > $HOME/notes-$f.md' 'behind a variable'
bash_tool allow 'echo x > $HOME/notes.md'
# `eval` can set TMPDIR from pieces the text doesn't show (#748 standards review).
bash_tool deny 'eval TMP""DIR=.cl""aude; echo x > "$TMPDIR/hooks/a"' 'behind a variable'
bash_tool deny 'x=/; d=$x..$x..; echo x > "$TMPDIR$d/x"' 'behind a variable'
# A brace, a glob or a quoted name could still spell `..` or set TMPDIR (#748 security review).
bash_tool deny 'echo x > $TMPDIR/{.,.}./x' 'behind a variable'
bash_tool deny 'echo x > $TMPDIR/.?/x' 'behind a variable'
bash_tool deny 'T""MPDIR=.claude; echo x > "$TMPDIR/hooks/a"' 'behind a variable'
bash_tool deny 'TMP\DIR=.claude; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'x=TMP; declare "${x}DIR=.claude"; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'read -r TMP"DIR" < /tmp/x; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'printf -v "TMP""DIR" .claude; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool allow 'printf x > "$TMPDIR/plan-605.md"'
# A stack's commands, as /factory writes them (#1113): the label's `=` is no assignment.
bash_tool allow 'scripts/factory/finish.sh stack 7 7-map /tmp/1.md /tmp/2.md --label 7-map-p1=review:admin'
bash_tool allow 'scripts/factory/split-size.sh 7-map-p1 7-map'
bash_tool allow 'node .github/scripts/factory-route.mjs route --base 7-map-p1'
bash_tool allow 'git rebase --update-refs 7-map-p1 7-map'
# Nor in a command with anything else built at run time (another `$`, a backtick, a brace), or a
# builtin that sets variables or runs code by name, child shells' text included, wherever it
# stands (a loop runs a later statement first; #748 security reviews).
bash_tool deny 'c=decl; ${c}are TMP=.claude; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'for i in 1 2; do echo x > $TMPDIR/hooks/a; $c TMP=1; done' 'behind a variable'
bash_tool deny '`echo decl`are TMP=x; echo x > $TMPDIR/a' 'behind a variable'
bash_tool deny '{dec,}lare TMP{DIR,}=.claude; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'echo $"x" > $TMPDIR/a' 'behind a variable'
bash_tool deny '. /tmp/set-tmpdir.sh; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'trap : EXIT; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny "bash -c 'source /tmp/x; echo x > \$TMPDIR/hooks/a'" 'behind a variable'
bash_tool deny "sh -c 'export TMP\"DIR\"=.claude'; echo x > \$TMPDIR/a" 'behind a variable'
bash_tool deny $'TMP\\\nDIR=.claude; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'ev?l TMP=1; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'ls apps/*.ts > "$TMPDIR/ls.txt"' 'behind a variable'
bash_tool deny 'shopt -s extglob; @(eval) TMP=1; echo x > $TMPDIR/hooks/a' 'behind a variable'
bash_tool deny 'echo x > $TMPDIR/a # (note)' 'behind a variable'
bash_tool allow 'pnpm test 2>&1 | tail -5 > "$TMPDIR/tail.txt"'
bash_tool allow 'x=1; echo x > $TMPDIR/a'
bash_tool allow 'pnpm test > "$TMPDIR/test.log" 2>&1'
bash_tool allow 'ls ./apps > "$TMPDIR/ls.txt"'
# A `..` elsewhere in the command is no part of the target: it passes.
bash_tool allow 'git log origin/main..HEAD > "$TMPDIR/log.txt"'
bash_tool allow 'echo x > "$TMPDIR/x"; ls ..'
# Outside a factory run: silent.
bash_tool allow 'D=.claude; rm $D/hooks/x' '' "$R" CLAUDE_CODE_REMOTE=true

# The folders that hold factory-route.mjs: .github and .github/scripts (#748). Other files in
# .github/scripts stay writable.
bash_tool deny 'rm -r .github/scripts' '`rm`'
bash_tool deny 'rm -rf .github' '`rm`'
bash_tool deny 'mv .github/scripts /tmp/s' '`mv`'
bash_tool deny 'mv .github /tmp/g' '`mv`'
bash_tool deny 'cp -r /tmp/scripts .github/' '`cp`'
bash_tool deny 'cp -r /tmp/github .github' '`cp`'
bash_tool deny 'rm .github/scripts/*.mjs' '`rm`'
bash_tool deny 'ln -s /tmp/x .github/scripts' '`ln`'
bash_tool allow 'echo x > .github/scripts/new-check.mjs'
bash_tool allow 'sed -i s/a/b/ .github/scripts/diff-notes.md'
bash_tool allow 'rm .github/scripts/old.mjs'
bash_tool allow 'cp /tmp/x .github/scripts/x.mjs'
bash_tool allow 'mkdir -p .github/workflows && echo x > .github/workflows/new.yml'
file_tool allow Write "$R/.github/scripts/new-check.mjs"
file_tool allow Edit "$R/.github/labeler.yml"

# `scripts/factory` names the folder only as a whole name: .github/scripts/factory-*.{sh,mjs} are
# other files (#781's run had reads of them refused).
bash_tool deny 'rm scripts/factory/finish.sh' '`rm`'
bash_tool deny "python3 -c 'open(\"scripts/factory\", \"w\")'" '`python3`'
bash_tool deny 'node -e 1 # ./scripts/factory/x' '`node`'
# Only .github/scripts/factory-… is let off: a `..` back into scripts/factory is still named
# (#748 security review).
bash_tool deny "python3 -c 'open(\"scripts/factory-x/../factory/finish.sh\", \"w\")'" '`python3`'
bash_tool deny "python3 -c 'open(\"apps/scripts/factory-x/../../../scripts/factory/a\", \"w\")'" '`python3`'
bash_tool deny "python3 -c 'open(\".github/scripts/factory-x/../../../scripts/factory/a\", \"w\")'" '`python3`'
bash_tool deny "python3 -c 'open(\".github/scripts/factory-route.mjs\", \"w\")'" '`python3`'
# The route's name in pieces or a pattern still counts (#748 standards review).
bash_tool deny "python3 -c \"open('.github/scripts/factory-rou'+'te.mjs','w')\"" '`python3`'
bash_tool deny "python3 -c \"import glob; open(glob.glob('.github/scripts/factory-route.mj?')[0],'w')\"" '`python3`'
bash_tool deny "python3 -c \"import glob; open(glob.glob('.github/scripts/factory-*')[0],'w')\"" '`python3`'
bash_tool deny "python3 -c \"open('.github/scripts/factory-'+'route.mjs','w')\"" '`python3`'
bash_tool allow "sed -n '1p' .github/scripts/factory-rules.mjs"
bash_tool allow "sed -n '1p' .github/scripts/factory-sweep-gather.sh"
bash_tool allow 'git diff -- .github/scripts/factory-sweep.mjs'
bash_tool allow 'pnpm vitest run .github/scripts/tests/factory-sweep.test.mjs'
bash_tool allow 'echo x > .github/scripts/factory-notes.md'

# --- any command whose text names a protected path, unless a pure read (#742 review) ----------
# The ways around a write list the review found; each is refused by the text rule.
bash_tool deny 'git checkout -- .claude/hooks/factory-stop-check.mjs' '`git`'
bash_tool deny 'git restore .claude/settings.json' '`git`'
bash_tool deny 'git checkout stash@{0} -- .claude/agents/code-reviewer.md' '`git`'
bash_tool deny "python3 -c 'open(\".claude/hooks/x\", \"w\")'" '`python3`'
bash_tool deny "node -e 'require(\"fs\").writeFileSync(\".claude/settings.json\", \"\")'" '`node`'
bash_tool deny "perl -e 'unlink \"scripts/factory/triage-stop.sh\"'" '`perl`'
bash_tool deny "ruby -e 'File.write(\".claude/agents/a.md\", \"\")'" '`ruby`'
bash_tool deny 'dd if=/dev/zero of=.claude/settings.json count=1' '`dd`'
bash_tool deny "awk '{print > \".claude/hooks/x\"}' /dev/null" '`awk`'
bash_tool deny 'awk -i inplace 1 .claude/settings.json' '`awk`'
bash_tool deny "sed -n 'w .claude/hooks/x' apps/web/src/page.tsx" '`sed`'
bash_tool deny 'find .claude/hooks -name "*.bak" -delete' '`find`'
bash_tool deny 'find scripts/factory -exec touch {} +' '`find`'
bash_tool deny 'rsync /tmp/x .claude/hooks/' '`rsync`'
bash_tool deny 'tar -xf /tmp/t.tar -C .claude/agents' '`tar`'
bash_tool deny 'unzip /tmp/z.zip -d scripts/factory' '`unzip`'
bash_tool deny 'wget -O .claude/hooks/x https://example.com/x' '`wget`'
bash_tool deny 'curl -o .claude/settings.json https://example.com/x' '`curl`'
bash_tool deny "eval 'echo x > .claude/hooks/x'" '`eval`'
bash_tool deny "echo 'echo x > .claude/hooks/x' | bash" '`echo`'
bash_tool deny "bash <<< 'rm .claude/settings.json'" '`bash`'
bash_tool deny 'X=.claude/hooks; rm "$X/factory-stop-check.mjs"' 'assignment'
bash_tool deny 'X=.claude/hooks && cp /tmp/x $X/' 'assignment'
bash_tool deny 'cat $(echo .claude/hooks/x)' 'substitution'
bash_tool deny 'cat `echo .claude/settings.json`' 'substitution'
bash_tool deny 'cp /tmp/x "$(echo .claude/hooks)/x"' 'substitution'
bash_tool deny 'busybox tee .claude/hooks/x < /tmp/x' '`busybox`'
# Reads that can write: a log file, an output file, a preprocessor, a config that runs a command.
bash_tool deny 'less -o .claude/settings.json apps/web/src/page.tsx' '`less`'
bash_tool deny 'git diff --output=.claude/hooks/x' '`git`'
bash_tool deny 'rg --pre /tmp/x.sh a .claude/hooks' '`rg`'
bash_tool deny 'git -c core.fsmonitor=/tmp/x.sh status -- .claude/hooks' '`git`'
# Text that only mentions a protected path is refused too: the rule can't tell a mention from a path.
bash_tool deny 'cp .claude/hooks/factory-stop-check.mjs /tmp/copy.mjs' '`cp`'
bash_tool deny 'git commit -m "test(web): mention > .claude/hooks in a message"' '`git`'
bash_tool deny "echo x > $O/.claude/hooks/x.sh" '`echo`'
bash_tool deny 'ln -s ../.claude/hooks/factory-stop-check.mjs apps/link.mjs' '`ln`'
bash_tool deny 'cp --sym .claude/settings.json /tmp/s.json' '`cp`'
bash_tool deny 'gh pr create --title x --body "changes scripts/factory/x.sh"' 'body-file'
bash_tool deny 'git commit -m "docs: .claude/hooks"' 'git commit -F'
# Other spellings of a protected path in the text (#742 delta review).
bash_tool deny "python3 -c \"open('.claude//hooks/a', 'w')\"" '`python3`'
bash_tool deny "python3 -c \"open('.claude/./hooks/a', 'w')\"" '`python3`'
bash_tool deny "node -e 'require(\"fs\").rmSync(\"scripts/.//factory\")'" '`node`'
bash_tool deny "perl -e 'unlink \".claude///settings.json\"'" '`perl`'
# The way out for a mention: the text in a file the Write tool made.
bash_tool allow 'git commit -F /tmp/commit-msg.txt'
bash_tool allow 'gh pr create --title "feat(web): pens (#605)" --body-file /tmp/pr-body.md'
bash_tool allow 'gh api -X PATCH repos/o/r/pulls/1 -F body=@/tmp/pr-body.md'

# --- allowed: the run's own git, writes outside the protected paths, pure reads ---------------
bash_tool allow 'git commit -qm "feat(web): chicken pen (#605)"'
bash_tool allow 'git add apps/web/src/page.tsx docs/notes.md'
bash_tool allow 'git switch -c 605-chicken-pen'
bash_tool allow 'git merge --no-edit origin/main'
bash_tool allow 'echo x > apps/web/src/new.ts'
bash_tool allow 'sed -i s/a/b/ apps/web/src/page.tsx'
bash_tool allow 'echo x > packages/sim/src/new.ts'
bash_tool allow 'mkdir -p docs/plans && echo x > docs/plans/605.md'
bash_tool allow 'git apply --check /tmp/p.diff'
bash_tool allow 'rm -rf node_modules/.cache'
bash_tool allow 'echo x > "$TMPDIR/plan.md"'
bash_tool allow 'pnpm check:fast 2>/dev/null'
bash_tool allow 'rm -f apps/web/src/*.tmp'
bash_tool allow 'rm -f /tmp/*.log'
bash_tool allow 'echo x > apps/web/s*/new.ts'
bash_tool allow 'link apps/web/src/page.tsx /tmp/p.tsx'
# .claude/skills holds the skills a run invokes (#829): a pattern there may reach one.
bash_tool deny 'sed -i s/a/b/ .claude/skills/*/SKILL.md' '`sed -i`'
bash_tool allow 'sed -i s/a/b/ .claude/skills/tdd/*.md'
bash_tool allow 'ln apps/web/src/page.tsx /tmp/page.tsx'
bash_tool allow 'rm apps/alias.mjs'
bash_tool allow 'echo x > apps/web/src/page-twin.tsx'
file_tool allow Edit "$R/apps/web/src/page-twin.tsx"
# Pure reads of the protected files, and the run's own scripts.
bash_tool allow 'cat .claude/settings.json'
bash_tool allow 'head -5 .claude/hooks/factory-stop-check.mjs && tail -n 3 .claude/settings.json'
bash_tool allow 'grep -n x .claude/agents/code-reviewer.md | wc -l'
bash_tool allow 'rg -n factory scripts/factory'
bash_tool allow 'ls -la .claude/hooks .claude/commands/factory.md'
bash_tool allow 'diff .claude/settings.json /tmp/settings.json'
bash_tool allow 'less .claude/commands/factory.md'
bash_tool allow 'wc -l .github/scripts/factory-route.mjs'
bash_tool allow 'git status && git diff -- .claude/hooks'
bash_tool allow 'git log --oneline -3 -- scripts/factory && git show HEAD:.claude/settings.json'
bash_tool allow 'git blame .claude/commands/factory.md > /tmp/blame.txt'
bash_tool allow 'scripts/factory/plan-comment.sh 707 /tmp/plan.md'
bash_tool allow 'scripts/factory/triage-stop.sh 707 "Which folder?"'

# --- the route CLI: `route` and `done <step>` by its path, from the top of a work tree (#766) ---
RC='node .github/scripts/factory-route.mjs'
bash_tool allow "$RC route"
bash_tool allow "$RC route --mode issue --labels area:web,feature --base origin/main"
bash_tool allow "$RC route --mode revise"
bash_tool allow "$RC done check:task"
bash_tool allow "$RC done check:task" '' "$R/.claude/worktrees/707-x"
bash_tool allow "$RC route --labels area:tooling" '' "$work/wt-out"
# /factory's step 4.2 and 4.4: stack-up.sh runs the route itself, so no pipe is needed.
bash_tool allow 'scripts/factory/stack-up.sh --mode issue --labels area:web,feature'
bash_tool allow 'scripts/factory/stack-up.sh' '' "$R/.claude/worktrees/707-x"
bash_tool allow 'scripts/factory/stack-up.sh /tmp/route.json'
bash_tool allow 'scripts/factory/stack-up.sh - < /tmp/route.json'
# Its flags reach the route CLI, so they follow the CLI's rule (#770 review).
bash_tool deny 'scripts/factory/stack-up.sh --base --output=x' '`stack-up.sh`'
bash_tool deny 'scripts/factory/stack-up.sh --base --output=.claude/hooks/PWNED' '`stack-up.sh`'
bash_tool deny 'scripts/factory/stack-up.sh --base ../x' '`stack-up.sh`'
bash_tool deny 'scripts/factory/stack-up.sh --mode -x' '`stack-up.sh`'
bash_tool deny 'scripts/factory/stack-up.sh --mode evil' '`stack-up.sh`'
bash_tool deny "scripts/factory/stack-up.sh --labels 'a b'" '`stack-up.sh`'
bash_tool deny 'scripts/factory/stack-up.sh --exec x' '`stack-up.sh`'
bash_tool deny 'scripts/factory/stack-up.sh --labels' '`stack-up.sh`'
bash_tool deny 'scripts/factory/stack-up.sh -x' '`stack-up.sh`'
bash_tool deny "$R/scripts/factory/stack-up.sh --base -x" '`stack-up.sh`'
# Anything more, or anything else naming it that isn't a pure read, is still refused.
bash_tool deny "$RC done check:task > /tmp/out" '`node`'
bash_tool deny "$RC done check:task >> .claude/hooks/x" 'a redirect'
bash_tool deny "$RC route < /tmp/in" '`node`'
bash_tool deny "$RC route | tee /tmp/x" '`node`'
bash_tool deny "$RC route 2>&1 | head" '`node`'
bash_tool deny "$RC done check:task && rm -rf .claude/hooks" '`rm`'
bash_tool deny "$RC done check:task; node -e 1" '`node`'
bash_tool deny "$RC done check:task & node -e 1" '`node`'
bash_tool deny "$RC done check:task"$'\n''node -e 1' '`node`'
bash_tool deny "$RC done \$(echo check:task)" 'substitution'
bash_tool deny "$RC done \"\$X\"" '`node`'
bash_tool deny "X=1 $RC done check:task" 'assignment'
bash_tool deny "env $RC done check:task" '`env`'
bash_tool deny "$RC route --base --output=.claude/hooks/x" '`node`'
bash_tool deny "$RC route --base -x" '`node`'
bash_tool deny "$RC route --labels -a" '`node`'
bash_tool deny "$RC route --base ../../etc" '`node`'
bash_tool deny "$RC route --base origin/main..HEAD" '`node`'
bash_tool deny "$RC route --mode evil" '`node`'
bash_tool deny "$RC route --mode" '`node`'
bash_tool deny "$RC route --base 'origin/main'" '`node`'
bash_tool deny "$RC done check:task extra" '`node`'
bash_tool deny "$RC done Check" '`node`'
bash_tool deny "$RC done" '`node`'
bash_tool deny "$RC verify" '`node`'
bash_tool deny "$RC  done check:task" '`node`'
bash_tool deny "node --require /tmp/x.js .github/scripts/factory-route.mjs route" '`node`'
bash_tool deny "node -e 'import(\"./.github/scripts/factory-route.mjs\")'" '`node`'
bash_tool deny 'node factory-route.mjs done check:task' '`node`'
bash_tool deny 'node ./.github/scripts/factory-route.mjs done check:task' '`node`'
bash_tool deny "node $R/.github/scripts/factory-route.mjs done check:task" '`node`'
bash_tool deny 'node apps/.github/scripts/factory-route.mjs done check:task' '`node`'
bash_tool deny "$RC done check:task" '`node`' "$R/apps"
bash_tool deny "$RC done check:task" '`node`' "$R/.claude/worktrees"
bash_tool deny "$RC done check:task" '`node`' "$O"
bash_tool deny 'bun .github/scripts/factory-route.mjs done check:task' '`bun`'
bash_tool deny 'cp /tmp/x .github/scripts/factory-route.mjs' '`cp`'
bash_tool deny 'sed -i s/a/b/ .github/scripts/factory-route.mjs' '`sed -i`'

# --- the route CLI's and the review merge's imports (#771) --------------------------------------
# Shell writes and commands that name them, as for factory-route.mjs; reads pass.
bash_tool deny 'echo x > .github/scripts/diff.mjs' 'a redirect'
bash_tool deny 'sed -i s/a/b/ .github/scripts/factory-review.mjs' '`sed -i`'
bash_tool deny "cd .github/scripts && python3 -c \"open('stack-base-guard.mjs','w')\"" 'stack-base-guard.mjs'
bash_tool deny 'rm .claude/commands/build.md' '`rm`'
bash_tool deny 'mv /tmp/x .claude/commands/plan.md' '`mv`'
bash_tool deny "node -e 'require(\"fs\").writeFileSync(\".github/scripts/diff.mjs\", \"\")'" '`node`'
bash_tool deny "python3 -c 'open(\".claude/commands/plan.md\", \"w\")'" '`python3`'
bash_tool deny "perl -e 'unlink \".github/scripts/factory-review.mjs\"'" '`perl`'
bash_tool deny "python3 -c \"open('.github/scripts/factory-rev'+'iew.mjs','w')\"" '`python3`'
# By its bare name too, as factory-route.mjs is (#771 spec review); diff.mjs is too common a name.
bash_tool deny "cd .github/scripts && python3 -c \"open('factory-review.mjs','w')\"" 'factory-review.mjs'
bash_tool deny "cd .github/scripts && node -e \"require('fs').writeFileSync('factory-review.mjs','')\"" 'factory-review.mjs'
bash_tool deny "ruby -e 'File.write(\".claude/commands/build.md\", \"\")'" '`ruby`'
bash_tool allow 'cat .github/scripts/diff.mjs .claude/commands/build.md'
bash_tool allow 'git diff -- .github/scripts/factory-review.mjs .claude/commands/plan.md'
bash_tool allow 'scripts/factory/review-merge.sh --round 1 --dir /tmp/r code-reviewer'
bash_tool allow 'echo x > .github/scripts/diff-notes.md'
bash_tool allow 'echo x > .claude/commands/planner.md'

# Every module in the repo that the run's code loads is protected, found from the import graph:
# its roots are each .github/scripts/*.mjs that a scripts/factory/ script or the /factory command
# names, and each hook module,
# followed through relative static and dynamic imports. A new import that isn't covered fails here.
# Prints each module the code in work tree $1 loads, repo-relative.
loaded_modules() {
  node --input-type=module -e '
    import { readFileSync, readdirSync, existsSync } from "node:fs";
    import { dirname, join, relative, resolve } from "node:path";
    const top = process.argv[1];
    const roots = new Set();
    const ls = (d, re) => existsSync(join(top, d)) ? readdirSync(join(top, d)).filter((f) => re.test(f)).map((f) => join(top, d, f)) : [];
    const named = [
      ...ls("scripts/factory", /^(?!.*\.test\.sh$).*\.sh$/),
      ...ls(".claude/commands", /^factory\.md$/),
      ...ls(".claude/commands/factory", /\.md$/),
    ];
    for (const f of named)
      for (const m of readFileSync(f, "utf8").matchAll(/\.github\/scripts\/[\w.-]+\.mjs/g)) roots.add(join(top, m[0]));
    for (const f of ls(".claude/hooks", /\.mjs$/)) roots.add(f);
    const seen = new Set();
    const queue = [...roots];
    while (queue.length > 0) {
      const f = queue.pop();
      if (seen.has(f) || !existsSync(f)) continue;
      seen.add(f);
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["\x27](\.{1,2}\/[^"\x27]+)["\x27]/g)) {
        const p = resolve(dirname(f), m[1]);
        if (!relative(top, p).startsWith("..")) queue.push(p);
      }
    }
    for (const f of [...seen].sort()) console.log(relative(top, f));
  ' "$1"
}
top=$(git -C "$(dirname "$hook")" rev-parse --show-toplevel)
write_real() { # path -> run the Write tool on $top/path, in a factory run on the real repo
  run_raw "{\"session_id\":\"t\",\"cwd\":$(json_str "$top"),\"hook_event_name\":\"PreToolUse\",\"tool_name\":\"Write\",\"tool_input\":{\"file_path\":$(json_str "$top/$1"),\"content\":\"x\"}}" \
    "${FACTORY[@]}" CLAUDE_PROJECT_DIR="$top"
}
mapfile -t loaded < <(loaded_modules "$top")
graph=" ${loaded[*]} "
for m in .github/scripts/factory-route.mjs .github/scripts/diff.mjs .github/scripts/factory-review.mjs \
  .github/scripts/stack-base-guard.mjs; do
  [[ $graph == *" $m "* ]] && record "import graph: reaches $m" ok || record "import graph: reaches $m ($graph)" no
done
for m in "${loaded[@]}"; do
  write_real "$m"
  expect deny "import graph: $m, which the run's code loads, is protected (add it to protected())" "${m##*/}"
done
# The check catches a new import: in the fixture repo, a route that imports a new module.
printf 'node .github/scripts/factory-route.mjs route\n' >"$R/scripts/factory/runs-route.sh"
printf 'import { x } from "./new-helper.mjs";\nimport("./lazy.mjs");\n' >"$R/.github/scripts/factory-route.mjs"
printf 'export const x = 1;\n' >"$R/.github/scripts/new-helper.mjs"
printf '\n' >"$R/.github/scripts/lazy.mjs"
mapfile -t fixture_loaded < <(loaded_modules "$R")
[[ " ${fixture_loaded[*]} " == *' .github/scripts/new-helper.mjs '* && " ${fixture_loaded[*]} " == *' .github/scripts/lazy.mjs '* ]] &&
  record 'import graph: finds a new static and dynamic import' ok || record "import graph: finds a new import (${fixture_loaded[*]})" no
file_tool allow Write "$R/.github/scripts/new-helper.mjs"
git -C "$R" checkout -q -- .github/scripts/factory-route.mjs
rm -f "$R/.github/scripts/new-helper.mjs" "$R/.github/scripts/lazy.mjs" "$R/scripts/factory/runs-route.sh"

# --- tests/acceptance/: writes refused, reads pass (#773; ADR-0012, D14) -----------------------
rule=D14
for tool in Edit Write MultiEdit NotebookEdit; do
  file_tool deny "$tool" "$R/tests/acceptance/game.test.ts"
done
file_tool deny Write "$R/tests/acceptance/new.test.ts"
file_tool deny Write "tests/acceptance/deep/new.test.ts"
file_tool deny Edit "$R/apps/../tests/acceptance/game.test.ts"
file_tool deny Edit "$R/.claude/worktrees/707-x/tests/acceptance/game.test.ts"
file_tool deny Write "$work/wt-out/tests/acceptance/new.test.ts"
bash_tool deny 'echo x > tests/acceptance/game.test.ts' 'a redirect'
bash_tool deny 'echo x >> tests/acceptance/new.test.ts' 'a redirect'
bash_tool deny 'sed -i s/a/b/ tests/acceptance/game.test.ts' '`sed -i`'
bash_tool deny 'perl -pi -e s/a/b/ tests/acceptance/game.test.ts' '`perl -i`'
bash_tool deny 'cp /tmp/x.ts tests/acceptance/game.test.ts' '`cp`'
bash_tool deny 'cp /tmp/x.ts tests/acceptance/' '`cp`'
bash_tool deny 'mv /tmp/x.ts tests/acceptance/new.test.ts' '`mv`'
bash_tool deny 'mv tests/acceptance/game.test.ts /tmp/' '`mv`'
bash_tool deny 'rm tests/acceptance/game.test.ts' '`rm`'
bash_tool deny 'rm -rf tests/acceptance' '`rm`'
bash_tool deny 'rm -rf tests' '`rm`'
bash_tool deny 'touch tests/acceptance/new.test.ts' '`touch`'
bash_tool deny 'echo x | tee tests/acceptance/new.test.ts' '`tee`'
bash_tool deny 'ln tests/acceptance/game.test.ts apps/game.ts' '`ln`'
bash_tool deny 'cd tests && rm acceptance/game.test.ts' '`rm`'
bash_tool deny 'cd apps && echo x > ../tests/acceptance/game.test.ts' 'a redirect'
bash_tool deny "bash -c 'echo x > tests/acceptance/a.ts'" 'a redirect'
bash_tool deny 'echo x > "$X/tests/acceptance/a.ts"' 'a redirect'
bash_tool deny 'rm tests/accept*/game.test.ts' '`rm`'
bash_tool deny 'cp /tmp/a tests/acceptance/{a,b}.ts' 'brace'
bash_tool deny 'echo x > tests/acceptance/game.test.ts' 'a redirect' "$R/.claude/worktrees/707-x"
bash_tool deny "echo x > $work/wt-out/tests/acceptance/game.test.ts" 'a redirect'
rule=D13
# A name that only contains the words is no acceptance path: refused as before, for D13.
bash_tool deny 'echo x > "$X/.claude/hooks/mytests/acceptance-x"' 'a redirect'
bash_tool deny 'cp a apps/mytests/acceptance-{a,b}.ts' 'brace'
# Reads pass, and so do running the suite and writes elsewhere under tests/.
bash_tool allow 'cat tests/acceptance/game.test.ts'
bash_tool allow 'grep -rn it tests/acceptance | wc -l'
bash_tool allow 'git diff origin/main -- tests/acceptance'
bash_tool allow 'pnpm test:acceptance'
bash_tool allow 'pnpm vitest run tests/acceptance/game.test.ts'
bash_tool allow 'cp tests/acceptance/game.test.ts /tmp/game.ts'
bash_tool allow 'echo x > tests/unit/x.test.ts'
bash_tool allow 'echo x > apps/web/src/acceptance.ts'
file_tool allow Edit "$R/tests/unit/x.test.ts"
file_tool allow Write "$R/tests/acceptance-notes.md"
# Outside a factory run: silent.
file_tool allow Edit "$R/tests/acceptance/game.test.ts" CLAUDE_CODE_REMOTE=true
file_tool allow Write "$R/tests/acceptance/new.test.ts" FACTORY_RUN=0
bash_tool allow 'rm -rf tests/acceptance' '' "$R" CLAUDE_CODE_REMOTE=true
bash_tool allow 'sed -i s/a/b/ tests/acceptance/game.test.ts' '' "$R" GITHUB_ACTIONS=true

# --- the rules a run reads (#829) by shell: the write forms, the text rule and the reads ------
bash_tool deny 'echo x > .github/factory-prompt.md' 'a redirect'
bash_tool deny 'echo x >> .github/factory-prompt.md' 'a redirect'
bash_tool deny 'sed -i s/a/b/ .github/factory-prompt.md' '`sed -i`'
bash_tool deny 'perl -pi -e s/a/b/ .github/factory-prompt.md' '`perl -i`'
bash_tool deny 'cp /tmp/x .github/factory-prompt.md' '`cp`'
bash_tool deny 'mv /tmp/x .github/factory-prompt.md' '`mv`'
bash_tool deny 'mv .github/factory-prompt.md /tmp/' '`mv`'
bash_tool deny 'rm .github/factory-prompt.md' '`rm`'
bash_tool deny 'echo x | tee .github/factory-prompt.md' '`tee`'
bash_tool deny 'truncate -s 0 .github/factory-prompt.md' '`truncate`'
bash_tool deny 'cd .github && echo x > factory-prompt.md' 'a redirect'
bash_tool deny 'cd apps && sed -i s/a/b/ ../.github/factory-prompt.md' '`sed -i`'
bash_tool deny 'rm .github/factory-pr*.md' '`rm`'
bash_tool deny 'echo x > .github/factory-prompt.md' 'a redirect' "$R/.claude/worktrees/707-x"
bash_tool deny "echo x > $work/wt-out/.github/factory-prompt.md" 'a redirect'
bash_tool deny "python3 -c 'open(\".github/factory-prompt.md\", \"w\")'" '`python3`'
bash_tool deny 'git checkout origin/main -- .github/factory-prompt.md' '`git`'
bash_tool deny 'echo x > .github/pull_request_template.md' 'a redirect'
bash_tool deny 'sed -i s/a/b/ .github/CODEOWNERS' '`sed -i`'
bash_tool deny 'cp /tmp/x docs/adr/0012-factory-as-a-routed-routine.md' '`cp`'
bash_tool deny 'rm -rf docs' '`rm`'
bash_tool deny 'sed -i s/a/b/ .claude/skills/code-review-and-quality/SKILL.md' '`sed -i`'
bash_tool deny 'echo x > .agents/skills/test-driven-development/SKILL.md' 'a redirect'
bash_tool deny 'rm .claude/skills/code-review' '`rm`'
bash_tool deny 'rm -rf .agents' '`rm`'
bash_tool deny 'echo x >> .agents/references/definition-of-done.md' 'a redirect'
bash_tool deny "python3 -c 'open(\".agents/references/definition-of-done.md\", \"w\")'" '`python3`'
bash_tool deny "python3 -c 'open(\".claude/skills/code-review/SKILL.md\", \"w\")'" '`python3`'
bash_tool allow 'cat .agents/references/definition-of-done.md'
bash_tool allow '.claude/skills/impeccable/scripts/impeccable context'
bash_tool allow 'cat .github/factory-prompt.md'
bash_tool allow 'grep -n Rules .github/factory-prompt.md .github/pull_request_template.md'
bash_tool allow 'git diff origin/main -- .github/factory-prompt.md'
bash_tool allow 'head -20 .claude/skills/code-review-and-quality/SKILL.md'
bash_tool allow 'echo x >> CONSTRAINTS.md'
bash_tool allow 'sed -i s/a/b/ docs/agents/code-style.md REVIEW.md AGENTS.md'
bash_tool allow 'echo x > docs/adr/0042-new.md'
bash_tool allow 'mkdir -p docs/plans && cp /tmp/x docs/plans/829.md'
file_tool allow Edit "$R/.github/factory-prompt.md" CLAUDE_CODE_REMOTE=true
bash_tool allow 'echo x > .github/factory-prompt.md' '' "$R" FACTORY_RUN=0

# Every file /factory and factory-prompt.md name, and every skill a run invokes, found from the
# text (#829): each is protected, or left writable below with the reason (the PR of #829 lists them).
# Left writable: the lane rules an issue may change, which code-owner review holds for the admin,
# and the CI reviewer reads REVIEW.md from main (AGENTS.md, CONSTRAINTS.md, REVIEW.md,
# docs/agents/code-style.md); the files a run's work changes (package.json, pnpm-lock.yaml,
# pnpm-workspace.yaml, .fallowrc.jsonc); and scripts/open-pr.sh and scripts/stack.sh, code
# finish.sh runs, not rules.
left_writable=' AGENTS.md CONSTRAINTS.md REVIEW.md docs/agents/code-style.md package.json pnpm-lock.yaml '
left_writable+='pnpm-workspace.yaml .fallowrc.jsonc scripts/open-pr.sh scripts/stack.sh '
rule_files() { # top -> each existing file named in a code span of factory.md or factory-prompt.md
  local f p
  for f in "$1/.claude/commands/factory.md" "$1/.github/factory-prompt.md"; do
    grep -o '`[^`]*`' "$f" | grep -oE '[A-Za-z0-9_./-]+' | while IFS= read -r p; do
      [[ -f $1/$p ]] && printf '%s\n' "$p"
    done
  done | sort -u
}
run_skills() { # top -> each skill the run invokes: named by /factory, its rules, /plan and /build,
  # as `agent-skills:<name>` or `<name>` in backticks, and by those skills in turn
  local top=$1 f s i=0 queue=("$1/.claude/commands/factory.md" "$1/.github/factory-prompt.md" \
    "$1/.claude/commands/plan.md" "$1/.claude/commands/build.md")
  local -A seen=()
  while ((i < ${#queue[@]})); do
    f=${queue[i]}
    i=$((i + 1))
    while IFS= read -r s; do
      [[ -d $top/.claude/skills/$s && -z ${seen[$s]:-} ]] || continue
      seen[$s]=1
      printf '%s\n' "$s"
      while IFS= read -r f; do queue+=("$f"); done < <(find -L "$top/.claude/skills/$s" -name '*.md')
    done < <(grep -ohE 'agent-skills:[a-z0-9-]+|`[a-z0-9-]+`' "$f" | sed -E 's/agent-skills://; s/`//g')
  done
}
mapfile -t named < <(rule_files "$top")
[[ " ${named[*]} " == *' .github/factory-prompt.md '* ]] &&
  record 'rule files: finds .github/factory-prompt.md' ok || record "rule files: finds .github/factory-prompt.md (${named[*]})" no
for m in "${named[@]}"; do
  write_real "$m"
  if [[ $left_writable == *" $m "* ]]; then
    expect allow "rule files: $m is left writable"
  else
    expect deny "rule files: $m, which /factory names, is protected (or add it to left_writable, with the reason)" "${m##*/}"
  fi
done
mapfile -t skills < <(run_skills "$top")
[[ " ${skills[*]} " == *' code-review-and-quality '* && " ${skills[*]} " == *' planning-and-task-breakdown '* ]] &&
  record 'run skills: finds code-review-and-quality and planning-and-task-breakdown' ok ||
  record "run skills: finds them (${skills[*]})" no
for s in "${skills[@]}"; do
  write_real ".claude/skills/$s/SKILL.md"
  expect deny "run skills: $s, which a run invokes, is protected (add it to run_skills)" SKILL.md
done
for m in "$top"/.agents/references/*; do
  write_real "${m#"$top"/}"
  expect deny "run skills: ${m#"$top"/}, a checklist the skills share, is protected" "${m##*/}"
done

# --- outside a factory run: no output, whatever the write --------------------------------------
file_tool allow Edit "$R/.claude/hooks/factory-stop-check.mjs" CLAUDE_CODE_REMOTE=true
file_tool allow Edit "$R/.claude/settings.json" FACTORY_RUN=0
file_tool allow Write "$R/.claude/agents/x.md" FACTORY_RUN=true
file_tool allow Edit "$R/.claude/commands/factory.md" GITHUB_ACTIONS=true GITHUB_WORKFLOW=factory
bash_tool allow 'rm -rf .claude/hooks' '' "$R" CLAUDE_CODE_REMOTE=true
bash_tool allow 'echo x > .claude/settings.json' '' "$R" GITHUB_ACTIONS=true GITHUB_WORKFLOW=factory
bash_tool allow 'sed -i s/a/b/ scripts/factory/triage-stop.sh' '' "$R" HOME=/x
bash_tool allow "python3 -c 'open(\".claude/hooks/x\", \"w\")'" '' "$R" CLAUDE_CODE_REMOTE=true
bash_tool allow 'git checkout -- .claude/settings.json' '' "$R" CLAUDE_CODE_REMOTE=true FACTORY_RUN=0
bash_tool allow 'cat $(echo .claude/hooks/x)' '' "$R" GITHUB_ACTIONS=true GITHUB_WORKFLOW=factory

# --- input it can't read: no output -----------------------------------------------------------
run_raw '{"hook_event_name": "PreToolUse", ' "${FACTORY[@]}"
expect allow 'malformed stdin'
run_raw '' "${FACTORY[@]}"
expect allow 'empty stdin'

echo "factory-self-edit-guard.test.sh: $pass passed, $fail failed"
((fail == 0))
