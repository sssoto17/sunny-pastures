#!/usr/bin/env bash
# shellcheck disable=SC2016 # backticks in single quotes are message text
# PreToolUse hook (#707; ADR-0012, D13): a factory run never edits its own command, rules, routes,
# hooks, personas or settings. The protected paths, in the repo and in any worktree of it (under
# .claude/worktrees/<name>/ or elsewhere, `git worktree add ../x`):
# - .claude/commands/factory.md, .claude/commands/factory/**, scripts/factory/**;
# - any file named factory-route.mjs, and what the run's code loads from .github/scripts:
#   diff.mjs (the route CLI's import), factory-review.mjs (review-merge.sh's parser; #771) and
#   stack-base-guard.mjs (the stack reader of finish.sh and revise-findings.sh; #1113);
# - .claude/commands/plan.md and build.md, the vendored /plan and /build /factory runs (#771);
# - .claude/hooks/**, .claude/agents/**, .claude/settings.json, .claude/settings.local.json;
# - the rules a run reads (#829): .github/factory-prompt.md, and what /factory and it name as rules,
#   .github/pull_request_template.md, .github/CODEOWNERS and
#   docs/adr/0012-factory-as-a-routed-routine.md; the skills the run invokes (run_skills below:
#   those /factory, factory-prompt.md, /plan and /build name, and those they name in turn), under
#   .claude/skills/<name>/** and .agents/skills/<name>/**, where the links lead; and the checklists
#   those skills share, .agents/references/**. Left writable (the test lists them, and fails on a
#   file /factory or factory-prompt.md names that is in neither list): AGENTS.md, CONSTRAINTS.md,
#   REVIEW.md and docs/agents/code-style.md, lane rules an issue may change, which code-owner
#   review holds for the admin; package.json, pnpm-lock.yaml, pnpm-workspace.yaml and
#   .fallowrc.jsonc, which a run's work changes; scripts/open-pr.sh and scripts/stack.sh, code
#   finish.sh runs, not rules. Skills no run names stay writable (impeccable, whose scripts write
#   next to it, fallow);
# - a folder that holds any of these (the repo root, .claude, .claude/commands, scripts, .github,
#   .github/scripts; #748; docs, docs/adr, .claude/skills, .agents, .agents/skills; #829).
# It also keeps a run out of tests/acceptance/** (#773; ADR-0012, D14), by the same path rules
# 1 and 3 below (tests/ counts as a folder that holds it), and names D14 when it refuses one.
# Rule 2 isn't extended to it: reading and running the acceptance tests stay allowed.
# In a factory run (FACTORY_RUN=1) it refuses exactly:
# 1. Edit, Write, MultiEdit and NotebookEdit on a protected path, after symlinks and `..`.
# 2. A Bash command whose text names .claude/hooks, .claude/settings, .claude/agents,
#    .claude/commands/factory, .claude/commands/plan.md or build.md, scripts/factory (but not in
#    .github/scripts/factory-sweep.mjs and its siblings), factory-route.mjs, factory-review.mjs,
#    .github/scripts/diff.mjs, stack-base-guard.mjs, or a rule file above (.github/factory-prompt.md,
#    .github/pull_request_template.md, .github/CODEOWNERS, docs/adr/0012-, a run skill under
#    .claude/skills/ or .agents/skills/, .agents/references), anywhere in it (quoted, in a
#    message, in a script string), unless every simple command in it is a pure read: cat, head,
#    tail, grep, ls, wc, diff, less (no options), rg (not --pre), git diff|log|show|status|blame
#    (not -c, --config-env, --output, --ext-diff, --textconv or --exec-path), or a script under
#    scripts/factory/ run by its path (stack-up.sh only with a route file, `-`, or route flags by
#    the rule below, since it passes them to the route CLI), none run through `env` (GIT_PAGER,
#    LESSOPEN and the like run commands). Such a command is refused outright when it holds
#    `$( … )`, backticks or `<( … )`, or an assignment (`X=`, `X+=`, `A[i]=`) or `env` in any statement, as the lexer
#    reads it (after `then`, `do` or `!` too; a statement of only assignments included), with a
#    raw-text check for one where a statement starts as a backstop.
# One Bash command is exempt from 2, 2b and 3 (#766; it can hold nothing they refuse): exactly
# `node .github/scripts/factory-route.mjs route [--mode m] [--labels a,b] [--base ref]` or
# `… done <step>`, in plain words (a value never starts with `-` nor holds `..`), run from the top
# of a work tree of this repo (route_cli).
# 2b. Any Bash command with a `$'…'` string holding a character escape (\x68, \150, \u…, \c…),
#    which spells a path the text doesn't show.
# 3. A shell write, as lib/shell-writes.sh finds it (redirects, `tee`, `sed -i`, `perl -i`, `cp`,
#    `mv`, `install`, `ln`, `link`, `rm`, `unlink`, `touch`, `truncate`, `git apply`, `patch`;
#    through wrappers, xargs and `bash -c`), whose target resolves to a protected path: relative
#    to the command's folder after `cd`, `..` and symlinks; `~`, $HOME, $PWD and
#    $CLAUDE_PROJECT_DIR expanded. Also refused: a relative target after a `cd` that may not have
#    run; a target behind any other variable or a substitution (`$D/hooks/x`, `$(…)`, backticks;
#    #748), except `$TMPDIR` followed by plain path characters with no `..`, when the command's
#    text, quotes removed and `$TMPDIR` taken out, holds only plain text (letters, digits,
#    `_./=:,+%@-`, `<>&|;`, spaces: no `$`, backtick, brace, glob, `(`, `~`, `#`), never names
#    TMPDIR, and runs no builtin that sets variables or runs code by name (`eval`, `declare`,
#    `export`, `read`, `printf -v`, `.`, `trap` …); a brace pattern; a
#    glob with `**`; a glob whose fixed folder is or holds a protected path, or that matches one on
#    disk now (each match, and each new name in a folder it matches); `sed -i`/`perl -i` under
#    xargs; a hard link of a protected file (`ln` without -s, `cp -l`, `link`); a write to a file
#    that is another name (hard link) of a protected file in any work tree on its file system.
# It can't see, and leaves to the command's rules and to code-owner review of the PR, which is the
# real boundary (this hook catches slips; every change to these paths reaches the admin there):
# - a path built at run time from pieces, or read from a file, a variable set in an earlier
#   command, or a program's output, when the command's text never names a protected path (a script
#   written to /tmp, or with the Write tool under apps/, and run in a later call; `python3 x.py`;
#   `cd .claude && …` writes it can't follow; TMPDIR set in an earlier call, or in this one
#   by a means the text doesn't name (a function or alias from an earlier call); a variable
#   path in the same command given to a write lib/shell-writes.sh doesn't detect:
#   `dd of=$D/hooks/a`, `git rm`, `find $D -delete`, `rsync`, an interpreter);
# - `git checkout <rev> -- .` or a top-level folder (`-- .claude`), `git restore --source=<rev> .`:
#   the text names no protected path;
# - a symlink or hard link the text doesn't name, used by a program (`python3 -c` on
#   apps/link/x where apps/link points into .claude/hooks);
# - git commands that change protected files without naming them: switch, checkout <branch>,
#   merge, rebase, reset, cherry-pick, stash pop; and git config set in an earlier call
#   (diff.external, a textconv driver, core.pager) that a later pure read runs;
# - a recursive copy whose tree lands on an existing hard link below the target folder;
# - for tests/acceptance/ only, since rule 2 doesn't cover it: a write that lib/shell-writes.sh
#   doesn't detect (`git checkout`/`restore`/`rm`/`mv`, `find -delete`, `rsync`, an interpreter,
#   `vitest -u`, `prettier --write`); a target behind a variable is refused as above, naming D13
#   (`X=tests/acceptance; rm $X/a`). scripts/factory/finish.sh refuses a branch whose diff touches
#   the path, and `guard / acceptance` fails its PR.
# Only FACTORY_RUN=1 turns it on: today's factory.yml may edit .claude/ and holds the PR for the
# admin (.github/factory-prompt.md), and attended and lane sessions, local or cloud, get no output.
# Exit 2 blocks the tool call and stderr goes back to the session. Reads the raw hook JSON on stdin
# without jq. Tests: factory-self-edit-guard.test.sh next to this file.
set -uo pipefail

[[ ${FACTORY_RUN:-} == 1 ]] || exit 0

# Without the libs the hook exits 1: Claude Code reports the error and lets the call through.
# shellcheck source-path=SCRIPTDIR source=lib/shell-lexer.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/shell-lexer.sh" || exit 1
# shellcheck source-path=SCRIPTDIR source=lib/shell-writes.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/shell-writes.sh" || exit 1

input=$(cat)
cwd=$(json_field cwd) || exit 0
tool=$(json_field tool_name) || exit 0

# Set REPLY to absolute path $1 with symlinks resolved (GNU `readlink -m`), else to $1.
real_path() {
  local r
  if r=$(readlink -m -- "$1" 2>/dev/null) && [[ -n $r ]]; then REPLY=$r; else REPLY=$1; fi
}

# The repo the run was started in. No repo, nothing to guard.
root=${CLAUDE_PROJECT_DIR:-}
[[ -n $root ]] || root=$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null) || exit 0
[[ -n $root ]] || exit 0
normalize_path / "$root"
real_path "$REPLY"
root=$REPLY
common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || common=''

# The decision a refusal names: protected() sets it for the path it matched, check_write for the
# word it reads (a local there, so it never leaks into the text rule's refusals).
rule=D13

deny() { # what path [note]
  if [[ $rule == D14 ]]; then
    cat >&2 <<EOF
Blocked: a factory run never writes under tests/acceptance/ (ADR-0012, D14): $1 on $2.${3:+
$3}
The acceptance tests are the admin's black-box check of the work, so agent PRs never change them,
and \`guard / acceptance\` fails a factory PR that does. Reading and running them stays allowed.
Don't work around this refusal with another tool. If the issue can't be done without changing
them, stop: write the plan comment's \`Report\` block if it exists (/factory, step 3), then end
with \`FACTORY stopped: needs a change to $2, which a factory run doesn't make (D14)\`.
EOF
    exit 2
  fi
  cat >&2 <<EOF
Blocked: a factory run never edits its own command, rules, routes, hooks, personas or settings
(ADR-0012, D13): $1 on $2.${3:+
$3}
They change only in a PR made outside a run, which the admin reviews. Don't work around this
refusal with another tool. If the issue can't be done without this change, stop: write the
plan comment's \`Report\` block if it exists (/factory, step 3), then end with
\`FACTORY stopped: needs a change to $2, which a factory run doesn't make (D13)\`.
EOF
  exit 2
}

# The skills a run invokes, read as rules (#829): named by /factory, factory-prompt.md, /plan and
# /build (`agent-skills:<name>`, or `<name>` in backticks), and by those skills in turn. The test
# walks the names and fails on one this list misses.
run_skills='api-and-interface-design|browser-testing-with-devtools|ci-cd-and-automation'
run_skills+='|code-review|code-review-and-quality|constraint-driven-development|context-engineering'
run_skills+='|debugging-and-error-recovery|deprecation-and-migration|doubt-driven-development'
run_skills+='|git-workflow-and-versioning|idea-refine|incremental-implementation|interview-me'
run_skills+='|observability-and-instrumentation|performance-optimization'
run_skills+='|planning-and-task-breakdown'
run_skills+='|security-and-hardening|shipping-and-launch|source-driven-development'
run_skills+='|spec-driven-development|test-driven-development'
run_skills_re="^\\.(claude|agents)/skills/($run_skills)(/|\$)"

# Is repo-relative path $1 protected, or a directory that holds a protected path? Sets rule to
# the decision that protects it.
protected() {
  case $1 in
    tests | tests/acceptance | tests/acceptance/*) rule=D14 && return 0 ;;
  esac
  rule=D13
  case $1 in
    '' | .claude | .claude/commands | .claude/worktrees | scripts) return 0 ;;
    .github | .github/scripts) return 0 ;; # they hold factory-route.mjs (#748)
    .claude/commands/factory.md | .claude/commands/factory | .claude/commands/factory/*) return 0 ;;
    scripts/factory | scripts/factory/*) return 0 ;;
    .claude/hooks | .claude/hooks/* | .claude/agents | .claude/agents/*) return 0 ;;
    .claude/settings.json | .claude/settings.local.json) return 0 ;;
    factory-route.mjs | */factory-route.mjs) return 0 ;;
    # What the route CLI and the scripts in scripts/factory load, and the vendored /plan and /build
    # /factory runs
    # (#771). The test walks the import graph and fails on a module this list misses.
    .github/scripts/diff.mjs | .github/scripts/factory-review.mjs) return 0 ;;
    .github/scripts/stack-base-guard.mjs) return 0 ;; # (#1113)
    .claude/commands/plan.md | .claude/commands/build.md) return 0 ;;
    # The rules a run reads (#829): factory-prompt.md, what /factory and it name as rules, and the
    # folders that hold them and the run's skills (run_skills_re).
    .github/factory-prompt.md | .github/pull_request_template.md | .github/CODEOWNERS) return 0 ;;
    docs | docs/adr | docs/adr/0012-factory-as-a-routed-routine.md) return 0 ;;
    .claude/skills | .agents | .agents/skills) return 0 ;;
    .agents/references | .agents/references/*) return 0 ;;
  esac
  [[ $1 =~ $run_skills_re ]]
}

# Set REPLY to absolute path $1 relative to the work tree of this repo that holds it, with a
# .claude/worktrees/<name>/ prefix dropped; return 1 when it is outside every work tree of it.
repo_rel() {
  local p=$1 d top
  if [[ $p == "$root" || $p == "$root"/* ]]; then
    p=${p#"$root"}
  else
    # Another work tree of the same repo (`git worktree add ../x`): the nearest existing folder
    # tells which repo, by its common git directory.
    [[ -n $common ]] || return 1
    d=$p
    until [[ -d $d || -z $d ]]; do d=${d%/*}; done
    [[ -n $d ]] || d=/
    [[ $(git -C "$d" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) == "$common" ]] || return 1
    top=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null) || return 1
    real_path "$top"
    top=$REPLY
    p=${p#"$top"}
  fi
  p=${p#/}
  [[ $p =~ ^\.claude/worktrees/[^/]+(/(.*))?$ ]] && p=${BASH_REMATCH[2]}
  REPLY=$p
}

# Print the path of each work tree of the repo, one per line.
work_trees() {
  local m
  while IFS= read -r m; do
    [[ $m == 'worktree '* ]] && printf '%s\n' "${m#worktree }"
  done < <(git -C "$root" worktree list --porcelain 2>/dev/null)
}

# Refuse a write by $2 to existing file $1 when it has another name that is protected: a hard
# link made before the run, or by a write this hook doesn't see, edits the protected file in place.
# Only a file with more than one name costs the search, over every work tree of the repo on the
# file's file system.
hard_link_alias() {
  local st n ino dev m trees=()
  st=$(stat -c '%h %i %d' -- "$1" 2>/dev/null) || return 0
  read -r n ino dev <<<"$st"
  ((n > 1)) || return 0
  while IFS= read -r m; do
    [[ $(stat -c %d -- "$m" 2>/dev/null) == "$dev" ]] && trees+=("$m")
  done < <(work_trees)
  [[ $(stat -c %d -- "$root" 2>/dev/null) == "$dev" ]] && trees+=("$root")
  ((${#trees[@]})) || return 0
  while IFS= read -r m; do
    real_path "$m"
    repo_rel "$REPLY" || continue
    protected "$REPLY" && deny "$2" "$1, a hard link to ${REPLY:-the repo root}"
  done < <(find "${trees[@]}" -xdev \( -name node_modules -o -name .git \) -prune -o -inum "$ino" -print 2>/dev/null)
  return 0
}

# Refuse when absolute path $1, written by $2, is protected. With $3 set, only the parent's
# symlinks are resolved: `rm` removes a link, not its target.
check_abs() {
  local p=$1
  if [[ -n ${3:-} ]]; then
    local parent=${p%/*}
    real_path "${parent:-/}"
    p=${REPLY%/}/${p##*/}
  else
    real_path "$p"
    p=$REPLY
    [[ -f $p ]] && hard_link_alias "$p" "$2"
  fi
  repo_rel "$p" || return 0
  protected "$REPLY" && deny "$2" "${REPLY:-the repo root}"
  return 0
}

# Called by check_writes (lib/shell-writes.sh) for word $1, a path that $2 writes, relative to
# directory $3 (default: the command's directory); $4 = rm for a removal.
check_write() {
  local w=$1 from=${3:-$here} var_re='^(~|\$\{?(HOME|PWD|CLAUDE_PROJECT_DIR)\}?)(/.*)?$'
  # A refusal before the path resolves (a variable, a brace pattern, an unsure `cd`) names the
  # decision by the word's text.
  local rule=D13
  [[ $w =~ (^|/)tests/acceptance(/|$) ]] && rule=D14
  if [[ $w =~ $var_re ]]; then
    case ${BASH_REMATCH[2]} in
      PWD) w=$here ;;
      CLAUDE_PROJECT_DIR) w=$root ;;
      *) w=${HOME:-} ;;
    esac
    [[ -n $w && $w != '?' ]] || deny "$2" "$1, a path it can't read"
    w+=${BASH_REMATCH[3]}
  fi
  if [[ $w == *'$'* || $w == *'`'* ]]; then
    # Behind a variable or a substitution, after any leading one above (`$PWD/$D/hooks/a`): its
    # value may be any path (`D=.claude; rm $D/hooks/x`), so refused unless it is plainly
    # elsewhere (#748).
    [[ $w =~ (^|/)(\.claude|scripts/factory|factory-route\.mjs|tests/acceptance)(/|$) ]] &&
      deny "$2" "$1"
    variable_elsewhere "$w" || deny "$2" \
      "$1, a path behind a variable or substitution (write under \$TMPDIR, or name the path)"
    return 0
  fi
  # A brace list or sequence expands to paths the hook doesn't work out: refused.
  [[ $w == *'{'*'}'* ]] && deny "$2" "$1, a brace pattern it doesn't expand (name each path)"
  normalize_path "$from" "$w"
  [[ $REPLY == '?' ]] &&
    deny "$2" "$1, relative to a folder a \`cd\` may not have reached (use an absolute path, or chain the \`cd\` with &&)"
  local abs=$REPLY nofollow=''
  [[ ${4:-} == rm && $w != */ ]] && nofollow=1
  [[ $abs == *[][*?]* ]] && check_pattern "$abs" "$2" "$nofollow"
  check_abs "$abs" "$2" "$nofollow"
}

# Is word $1, a write target behind a variable or a substitution, plainly outside every work tree
# of the repo (#748)? Only `$TMPDIR` (or `${TMPDIR}`) followed by plain path text with no `..`, in
# a command whose whole text, every `$TMPDIR` taken out and quotes removed, holds only plain text
# (so nothing in it is built at run time: no name, no command, no value), never names TMPDIR (`T""MPDIR=x` names it once quotes go) and runs no builtin that sets variables or
# runs code by name (`declare`, `read`, `printf -v`, `.`, `trap` …), child shells' text included. A
# fixed folder outside the repo before a variable isn't enough: the value can climb out of it with
# a `..` the text never shows (`x=.; … /var/tmp/$x$x/…`). Each condition answers a bypass the
# security reviews of #748 found; together they fail closed.
variable_elsewhere() {
  local w=$1 rest
  [[ $w =~ ^\$(TMPDIR|\{TMPDIR\})(/[A-Za-z0-9_.,:@+=/-]*)?$ && $w != *..* ]] || return 1
  local braced='${TMPDIR}' plain='$TMPDIR'
  # A backslash-newline joins two lines into one word (`TMP\<newline>DIR=x`).
  rest=${command//$'\\\n'/}
  rest=${rest//"$braced"/}
  rest=${rest//"$plain"/}
  rest=${rest//[\"\'\\]/}
  # Plain text only, by an allowlist: a glob, an extglob, a brace, `~` or another `$` can spell a
  # name the text doesn't show (`ev?l`, `@(eval)`).
  local plain_re='^[A-Za-z0-9_./=:,+%@<>&|;[:space:]-]*$'
  [[ $rest =~ $plain_re && $rest != *TMPDIR* ]] || return 1
  local setters='eval|declare|typeset|export|local|readonly|read|mapfile|readarray|source|trap|let'
  setters+='|alias|enable|getopts|wait|builtin|command'
  [[ ! $rest =~ (^|[^A-Za-z0-9_.-])($setters)([^A-Za-z0-9_.-]|$) ]] || return 1
  [[ ! $rest =~ printf[[:space:]]+-v ]] || return 1
  # `.` as a command: it sources a file.
  local dot_re='(^|[;&|(!]|[[:space:]])\.([[:space:]]|$)'
  [[ ! $rest =~ $dot_re ]]
}

# Refuse a write by $2 through glob pattern $1 (absolute) when the shell may expand it to a
# protected path; $3 as check_abs takes it. Checked: the fixed folder before the first pattern
# character (it may hold a protected path the pattern reaches later), each path the pattern matches
# now, and each new name in a folder that its folder part matches, symlinks and `..` resolved.
check_pattern() {
  local lit=${1%%[][*?]*} m
  # `**` recurses in zsh and under bash's globstar, not in compgen: it can't stand in for the shell
  # that runs the command. (A `( … )` qualifier never gets here: the lexer splits the word at `(`.)
  [[ $1 == *'**'* ]] && deny "$2" "$1, a pattern with \`**\`, which shells expand differently"
  lit=${lit%/*}
  real_path "${lit:-/}"
  if repo_rel "$REPLY" && protected "$REPLY"; then
    deny "$2" "$1, a pattern that may match a path in ${REPLY:-the repo root}"
  fi
  while IFS= read -r m; do check_abs "$m" "$2" "$3"; done < <(compgen -G "$1")
  if [[ ${1%/*} == *[][*?]* ]]; then
    while IFS= read -r m; do check_abs "$m/${1##*/}" "$2" "$3"; done < <(compgen -G "${1%/*}")
  fi
  return 0
}

write_unknown() { deny "$1" "files it can't name"; }

# Called by check_writes for a source $1 that $2 hard-links: the new name would edit it in place.
check_link_source() { check_write "$1" "$2 (a hard link)"; }

# Is simple command "$@" (its name in $name) a pure read: it reads files and prints, and has no
# option that writes a file or runs a command? The run's own scripts (scripts/factory/<name>, run
# by their path) count too: the run calls them, and the guard keeps them from being changed.
pure_read() {
  # Its environment can make a read run a command (GIT_EXTERNAL_DIFF, GIT_PAGER, LESSOPEN,
  # RIPGREP_CONFIG_PATH …): a leading assignment or `env` (with_env, from the lexer) is no pure read.
  ((with_env)) && return 1
  case $name in
    cat | head | tail | grep | ls | wc | diff) return 0 ;;
    # No options: -o/-O/--log-file write a log, -k/--lesskey can set LESSOPEN, `+cmd` runs one.
    less) [[ ! " ${*:2}" =~ \ [-+] ]] ;;
    rg) [[ " $* " != *' --pre'* ]] ;; # --pre runs a command on each file
    git)
      # -c/--config-env can run a command (core.fsmonitor), as can --ext-diff, --textconv and
      # --exec-path; --output writes a file.
      [[ " $* " =~ \ (-c|--config-env|--output|--ext-diff|--textconv|--exec-path) ]] && return 1
      gdir=$here
      parse_git_args "${@:2}"
      [[ $git_sub =~ ^(diff|log|show|status|blame)$ ]]
      ;;
    *)
      [[ $1 =~ ^(\./|$root/)?scripts/factory/[A-Za-z0-9_.-]+$ ]] || return 1
      # stack-up.sh hands its flags to the route CLI: they follow route_cli's rule (#770 review).
      [[ $name != stack-up.sh ]] || stack_up_args "${@:2}"
      ;;
  esac
}

# Every simple command: its writes are checked; the first that isn't a pure read is kept, for the
# text rule below.
not_read=''
check_command() {
  check_writes "$@"
  [[ -n $not_read ]] || pure_read "$@" || not_read=$name
}

# The run's one call that names factory-route.mjs and isn't a pure read: the route CLI's `route`
# and `done <step>`, by its path from the top of a work tree of this repo (#766). The whole command
# must match: plain words from a closed set of characters, single spaces, so no quote, variable,
# substitution, glob, redirect, pipe, separator or newline can appear, no value starts with `-`
# (`--base --output=x` would reach `git diff` as an option), and no `..` (`--base ../../x`).
# The modes and the step grammar copy MODES and STEP_NAME in factory-route.mjs: a new mode there
# needs adding here too. scripts/factory/stack-up.sh checks its route flags by the same rule:
# change both.
route_val='[A-Za-z0-9_.,:/][A-Za-z0-9_.,:/-]*'
route_flags="( --mode (issue|revise|conflict)| --labels $route_val| --base $route_val)*"
route_re="^node \\.github/scripts/factory-route\\.mjs (route$route_flags|done [a-z0-9][a-z0-9:._-]{0,63})\$"
route_cli() {
  [[ $1 =~ $route_re && $1 != *..* ]] || return 1
  local top
  top=$(git -C "$cwd" rev-parse --show-toplevel 2>/dev/null) || return 1
  real_path "$top"
  top=$REPLY
  real_path "$cwd"
  [[ $top == "$REPLY" ]] || return 1
  [[ -n $common ]] || return 1
  local git_dir
  git_dir=$(git -C "$cwd" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  real_path "$common"
  local want=$REPLY
  real_path "$git_dir"
  [[ $REPLY == "$want" ]]
}

# Are words "$@" arguments scripts/factory/stack-up.sh may take? A route file or `-`, or route
# flags by route_cli's rule, since it passes them to the route CLI (#770 review).
stack_up_args() {
  (($# == 1)) && [[ $1 == - || $1 != -* ]] && return 0
  local a flags=${*:+ $*}
  for a; do [[ $a != *[[:space:]]* ]] || return 1; done
  [[ $flags =~ ^$route_flags$ && $flags != *..* ]]
}

# Set REPLY to text $1 with each `.github/scripts/factory-<name>` spelled `f@ctory-`, so it no
# longer reads as scripts/factory, unless <name> (its file-name characters) could still become
# route.mjs or review.mjs (#771): empty or a start of one, as in `factory-'+'route.mjs`,
# `factory-rou*` or `factory-*` (#748 review).
mask_github_factory() {
  local rest=$1 out='' name stem=.github/scripts/factory-
  while [[ $rest == *"$stem"* ]]; do
    out+=${rest%%"$stem"*}
    rest=${rest#*"$stem"}
    [[ $rest =~ ^[A-Za-z0-9_.-]* ]]
    name=${BASH_REMATCH[0]}
    if [[ route.mjs == "$name"* || review.mjs == "$name"* ]]; then
      out+=$stem
    else
      out+=.github/scripts/f@ctory-
    fi
  done
  REPLY=$out$rest
}

# The protected paths as text: any command whose text names one must be a pure read (#742 review).
named_re='\.claude/(hooks|settings|agents|commands/factory|commands/plan\.md|commands/build\.md)'
named_re+='|scripts/factory|\.github/scripts/diff\.mjs|stack-base-guard\.mjs'
# The rules a run reads (#829).
named_re+='|\.github/(factory-prompt\.md|pull_request_template\.md|CODEOWNERS)|docs/adr/0012-'
named_re+="|\\.(claude|agents)/skills/($run_skills)([^a-z0-9-]|\$)|\\.agents/references"
# The protected names that start `factory-`, read in the unmasked text (below).
named_factory_re='factory-route\.mjs|factory-review\.mjs'
# Where a statement starts (the start, a separator, `(`, `{`, a newline, or a keyword before it),
# then an assignment: NAME=, NAME+=, NAME[…]=.
assign_re=$'(^|[;&|({\n]|(^|[[:space:];&|({])(then|do|else|elif|while|until|!|time)[[:space:]])[[:space:]]*[A-Za-z_][A-Za-z0-9_]*(\\[[^]]*\\])?\\+?='
# `$'…'` with an escape that spells a character by number or control code.
ansi_escape_re=$'\\$\'([^\'\\\\]|\\\\.)*\\\\[0-7xuUc]'
# The way out when a command only mentions a protected path (a commit message, a PR body).
mention_hint='If you only mention the path (a commit message, a PR body), put the text in a file made
with the Write tool and pass the file: `git commit -F <file>`, `gh … --body-file <file>`.'

case $tool in
  Bash)
    command=$(json_field command) || exit 0
    route_cli "$command" && exit 0
    # A character escape in `$'…'` (\x68, \150, h, \cX) spells any path without its text.
    [[ $command =~ $ansi_escape_re ]] &&
      deny "a \`\$'…'\` string with a character escape" 'a path it can'"'"'t read from the text'
    named=''
    # Other spellings of the same path: `.claude//hooks`, `.claude/./hooks`.
    text=$command
    while [[ $text == *//* || $text == */./* ]]; do
      text=${text//\/\//\/}
      text=${text//\/.\//\/}
    done
    # `.github/scripts/factory-sweep.mjs` and its siblings are no protected path (#781's run).
    # factory-route.mjs and factory-review.mjs are still read in the unmasked text, and any other
    # `scripts/factory`, a `..` back into it included, still counts.
    mask_github_factory "$text"
    if [[ $REPLY =~ $named_re || $text =~ $named_factory_re ]]; then
      named=${BASH_REMATCH[0]}
      # A substitution's output is a path or a command the hook can't read from the text.
      [[ $command == *'$('* || $command == *'`'* || $command == *'<('* || $command == *'>('* ]] &&
        deny 'a command with a substitution (`$( … )`, backticks or `<( … )`)' "$named" "$mention_hint"
    elif [[ ! $command =~ [\'\"\\] &&
      ! $command =~ (git|\>|tee|sed|perl|cp|mv|install|ln|link|rm|touch|truncate|patch|sh) ]]; then
      # Nothing that writes: skip the lexer. Only for unquoted text, as in block-coordinator-work.sh.
      exit 0
    fi
    # A backstop to the lexer's any_env below: an assignment where a statement starts, in the raw
    # text (`X=`, `X+=`, `A[i]=`).
    [[ -n $named && $text =~ $assign_re ]] &&
      deny 'a command with an assignment (it can set what a read runs)' "$named" "$mention_hint"
    any_env=0
    lex_command "$command"
    walk_commands "$cwd"
    # An assignment in any statement (after `then`, `do`, `!` too, or a statement of only
    # assignments) can change an exported variable a later read runs: GIT_PAGER=x; git log.
    ((any_env)) && [[ -n $named ]] &&
      deny 'a command with an assignment or `env` (it can set what a read runs)' "$named" "$mention_hint"
    [[ -n $named && -n $not_read ]] &&
      deny "\`$not_read\`, which isn't a pure read, in a command that names" "$named" "$mention_hint"
    ;;
  Edit | Write | MultiEdit | NotebookEdit)
    path=$(json_field file_path) || path=$(json_field notebook_path) || exit 0
    # shellcheck disable=SC2088 # a literal `~` in the tool input stands for home
    [[ $path == '~' || $path == '~/'* ]] && path=${HOME:-}${path:1}
    normalize_path "$cwd" "$path"
    [[ $REPLY == '?' ]] && deny "$tool" "$path, a path it can't read"
    check_abs "$REPLY" "$tool"
    ;;
esac
exit 0
