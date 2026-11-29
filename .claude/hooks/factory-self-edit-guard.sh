#!/usr/bin/env bash
# shellcheck disable=SC2016 # backticks in single quotes are message text
# PreToolUse hook (#707; ADR-0012, D13): a factory run never edits its own command, routes, hooks,
# personas or settings. In a factory run (FACTORY_RUN=1, the routine's environment, as
# factory-stop-check.mjs reads it) it refuses writes to:
# - the /factory command: .claude/commands/factory.md, .claude/commands/factory/** and the scripts
#   it calls, scripts/factory/**;
# - the routes: any file named factory-route.mjs (#708 picks its folder);
# - the hooks and personas: .claude/hooks/**, .claude/agents/**;
# - the settings that register them: .claude/settings.json and .claude/settings.local.json;
# - a directory that holds any of these (`rm -r .claude`, `mv scripts x`, `git apply` or `patch` in
#   the repo root, which may write anywhere in it).
# The same paths count inside a worktree of the repo, under .claude/worktrees/<name>/ or anywhere
# else (`git worktree add ../x`), since a run's PR from there would change them too. Writes are
# Edit, Write, MultiEdit and NotebookEdit by their path, and the shell writes that
# block-coordinator-work.sh finds (lib/shell-writes.sh: redirects, `tee`, `sed -i`, `perl -i`,
# `cp`, `mv`, `install`, `ln`, `rm`, `unlink`, `touch`, `truncate`, `git apply`, `patch`), with
# wrappers and `bash -c` strings looked through (lib/shell-lexer.sh). When in doubt it refuses: a
# relative path after a `cd` that may not have run, a target behind a variable whose text names one
# of these paths, a glob or brace pattern whose fixed folder is or holds one of them, and `sed -i`
# or `perl -i` under xargs. A hard link counts as the file it names: `ln` (without -s) or `cp -l`
# of a protected file is refused, and so is a write to any name of a protected file. Known misses,
# held by the command's own rules and by code-owner review of the PR: writes the lib doesn't see
# (`node -e`, `python3`, `curl -o`, `git checkout -- <path>`, `git restore`, `git stash pop`,
# `$( … )` bodies).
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

deny() { # what path
  cat >&2 <<EOF
Blocked: a factory run never edits its own command, routes, hooks, personas or settings
(ADR-0012, D13): $1 on $2.
They change only in a PR made outside a run, which the admin reviews. Don't work around this
refusal with another tool. If the issue can't be done without this change, stop: end with
\`FACTORY stopped: needs a change to $2, which a factory run doesn't make (D13)\`.
EOF
  exit 2
}

# Is repo-relative path $1 protected, or a directory that holds a protected path?
protected() {
  case $1 in
    '' | .claude | .claude/commands | .claude/worktrees | scripts) return 0 ;;
    .claude/commands/factory.md | .claude/commands/factory | .claude/commands/factory/*) return 0 ;;
    scripts/factory | scripts/factory/*) return 0 ;;
    .claude/hooks | .claude/hooks/* | .claude/agents | .claude/agents/*) return 0 ;;
    .claude/settings.json | .claude/settings.local.json) return 0 ;;
    factory-route.mjs | */factory-route.mjs) return 0 ;;
  esac
  return 1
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
    [[ $m == 'worktree '* ]] || continue
    m=${m#worktree }
    [[ $(stat -c %d -- "$m" 2>/dev/null) == "$dev" ]] && trees+=("$m")
  done < <(git -C "$root" worktree list --porcelain 2>/dev/null)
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
  if [[ $w =~ $var_re ]]; then
    case ${BASH_REMATCH[2]} in
      PWD) w=$here ;;
      CLAUDE_PROJECT_DIR) w=$root ;;
      *) w=${HOME:-} ;;
    esac
    [[ -n $w && $w != '?' ]] || deny "$2" "$1, a path it can't read"
    w+=${BASH_REMATCH[3]}
  elif [[ $w == *'$'* || $w == *'`'* ]]; then
    # Behind a variable or a substitution: refused only when its text names a protected path.
    [[ $w =~ (^|/)(\.claude|scripts/factory|factory-route\.mjs)(/|$) ]] && deny "$2" "$1"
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

# Refuse a write by $2 through glob pattern $1 (absolute) when the shell may expand it to a
# protected path; $3 as check_abs takes it. Checked: the fixed folder before the first pattern
# character (it may hold a protected path the pattern reaches later), each path the pattern matches
# now, and each new name in a folder that its folder part matches, symlinks and `..` resolved.
check_pattern() {
  local lit=${1%%[][*?]*} m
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

check_command() { check_writes "$@"; }

case $tool in
  Bash)
    command=$(json_field command) || exit 0
    # Nothing that writes: skip the lexer. Only for unquoted text, as in block-coordinator-work.sh.
    if [[ ! $command =~ [\'\"\\] &&
      ! $command =~ (git|\>|tee|sed|perl|cp|mv|install|ln|link|rm|touch|truncate|patch|sh) ]]; then
      exit 0
    fi
    lex_command "$command"
    walk_commands "$cwd"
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
