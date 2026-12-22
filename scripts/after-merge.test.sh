#!/usr/bin/env bash
# Tests for after-merge.sh through its command line, against throwaway git repos under $TMPDIR:
# a bare "origin", the main folder cloned from it, and a lane worktree under
# .claude/worktrees/. A PR's squash merge is a commit pushed to origin from a third clone.
# `gh` is a fake on PATH: it logs its calls and answers `gh api .../pulls?...` (REST, #346) from
# $work/prs (the rows its --jq filter prints), or runs that filter over $work/prs.json. It
# answers `gh api .../pulls/<N>` (REST "Get a pull request") by running the --jq filter over
# $work/pulls/<N>.json, and fails like a 404 when there's no such file.
# `stat` is a fake on PATH too: it reports the paths listed in $work/placeholders as the
# sandbox's /dev/null placeholders (a character device, 1:3), which a test can't create without
# root, and runs the real stat for everything else.
# Run: bash scripts/after-merge.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/after-merge.sh"
pass=0
fail=0

work=$(mktemp -d "${TMPDIR:-/tmp}/after-merge-test.XXXXXX")
work=$(cd "$work" && pwd -P)
trap 'chmod -R u+w "$work" 2>/dev/null; rm -rf "$work"' EXIT
mkdir -p "$work/bin"

# Git for the test repos only: no user or system config, a fixed identity.
cat >"$work/gitconfig" <<'EOF'
[user]
  name = Test
  email = test@example.com
[init]
  defaultBranch = main
[advice]
  detachedHead = false
EOF
export GIT_CONFIG_GLOBAL="$work/gitconfig" GIT_CONFIG_NOSYSTEM=1

# --- fakes ------------------------------------------------------------------------------------
cat >"$work/bin/gh" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
printf '%s\n' "$*" >>"$dir/calls"
if [[ $1 == api && $2 == --paginate && $3 == repos/sssoto17/sunny-pastures/pulls\?* ]]; then
  [[ -f $dir/fail-gh ]] && { echo "fake: gh failed" >&2; exit 1; }
  if [[ -f $dir/prs.json ]]; then
    [[ $4 == --jq ]] || { echo "fake: no --jq filter" >&2; exit 98; }
    jq -r "$5" "$dir/prs.json"
    exit
  fi
  cat "$dir/prs" 2>/dev/null
  exit 0
fi
if [[ $1 == api && $2 =~ ^repos/sssoto17/sunny-pastures/pulls/([0-9]+)$ ]]; then
  [[ $3 == --jq ]] || { echo "fake: no --jq filter" >&2; exit 98; }
  file=$dir/pulls/${BASH_REMATCH[1]}.json
  [[ -f $file ]] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
  jq -r "$4" "$file"
  exit
fi
echo "fake: unexpected gh call: $*" >&2
exit 99
FAKE
real_stat=$(command -v stat)
cat >"$work/bin/stat" <<FAKE
#!/usr/bin/env bash
for last; do :; done
if [[ -f $work/placeholders ]] && grep -qxF -- "\$last" "$work/placeholders"; then
  echo 'character special file|1:3'
  exit 0
fi
exec $real_stat "\$@"
FAKE
chmod +x "$work/bin/gh" "$work/bin/stat"

# --- fixtures ---------------------------------------------------------------------------------
# reset: origin with one commit, the main folder at it, and lane 9-lane on chore/9-lane with one
# pushed commit. Sets main, lane, branch, tip.
branch=chore/9-lane
reset() {
  chmod -R u+w "$work" 2>/dev/null
  rm -rf "$work/origin.git" "$work/seed" "$work/main" "$work"/calls "$work"/prs \
    "$work"/fail-gh "$work"/placeholders "$work"/err "$work"/pulls
  : >"$work/mountinfo"
  git init -q --bare "$work/origin.git"
  git clone -q "$work/origin.git" "$work/seed" 2>/dev/null
  printf 'node_modules/\ncoverage/\n*.tsbuildinfo\n.env*\n.scratch/\n' >"$work/seed/.gitignore"
  echo hello >"$work/seed/README.md"
  mkdir -p "$work/seed/.claude/hooks"
  echo '{}' >"$work/seed/.claude/settings.json"
  echo 'exit 0' >"$work/seed/.claude/hooks/old.sh"
  git -C "$work/seed" add .gitignore README.md .claude
  git -C "$work/seed" commit -qm init
  git -C "$work/seed" push -q origin main
  git clone -q "$work/origin.git" "$work/main"
  main=$work/main
  lane=$main/.claude/worktrees/9-lane
  git -C "$main" worktree add -q --no-track -b "$branch" "$lane" origin/main
  echo lane >"$lane/lane.txt"
  git -C "$lane" add lane.txt
  git -C "$lane" commit -qm "lane work"
  tip=$(git -C "$lane" rev-parse HEAD)
}

# merge_pr [path=content...]: the admin squash-merges the lane's PR (#12, at the lane's tip) on
# GitHub: origin/main gets one new commit with lane.txt plus any extra files given.
merge_pr() {
  local pair
  git -C "$work/seed" pull -q --ff-only origin main
  echo lane >"$work/seed/lane.txt"
  git -C "$work/seed" add lane.txt
  for pair in "$@"; do
    mkdir -p "$(dirname "$work/seed/${pair%%=*}")"
    printf '%s\n' "${pair#*=}" >"$work/seed/${pair%%=*}"
    git -C "$work/seed" add "${pair%%=*}"
  done
  git -C "$work/seed" commit -qm "lane work (#12)"
  git -C "$work/seed" push -q origin main
  printf '12\t%s\thttps://github.com/sssoto17/sunny-pastures/pull/12\n' "$tip" >"$work/prs"
}

run() { # args... -> runs the script from the main folder; sets code, out, err, calls
  out=$(cd "$main" && PATH="$work/bin:$PATH" AFTER_MERGE_MOUNTINFO="$work/mountinfo" bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
  calls=$(cat "$work/calls" 2>/dev/null || true)
}

ok() { pass=$((pass + 1)); }
bad() { # message
  fail=$((fail + 1))
  printf 'FAIL: %s\n  args: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n  gh calls: %s\n' \
    "$1" "${args[*]}" "$code" "$out" "$err" "$calls"
}
assert() { # message command... -> ok if the command succeeds
  if "${@:2}"; then ok; else bad "$1"; fi
}
contains() { [[ $1 == *"$2"* ]]; }
expect_code() { assert "expected exit $1" test "$code" -eq "$1"; }
expect_err() { assert "expected stderr to contain: $1" contains "$err" "$1"; }
expect_out() { assert "expected stdout to contain: $1" contains "$out" "$1"; }
case_() { args=("$@"); run "$@"; }
# File modes don't stop root, so a read-only case can't hold for it (the factory routine's
# container runs as root, #799): as root it skips with a visible line; a normal user runs it.
skipped=0
skip_as_root() { # case -> succeeds (skip it) as root, after printing the skip
  ((EUID == 0)) || return 1
  skipped=$((skipped + 1))
  printf 'SKIP (root): %s\n' "$1"
}

main_at() { git -C "$main" rev-parse HEAD; }
origin_main() { git -C "$work/origin.git" rev-parse main; }
# Not `git … | grep -q`: grep stops at the first match, and with pipefail git's SIGPIPE would fail it.
is_registered() { local list; list=$(git -C "$main" worktree list --porcelain); grep -qxF "worktree $1" <<<"$list"; }
registered() { is_registered "$lane"; }
has_branch() { git -C "$main" show-ref --verify --quiet "refs/heads/$branch"; }
expect_untouched() { # main where it was ($1), the worktree and the branch still there
  assert "expected main to stay at ${1:0:7}" test "$(main_at)" == "$1"
  assert "expected the worktree to stay registered" registered
  assert "expected the worktree folder to stay" test -d "$lane"
  assert "expected the branch to stay" has_branch
}
expect_tidied() { # main at origin/main, worktree and branch gone
  assert "expected main at origin/main" test "$(main_at)" == "$(origin_main)"
  if registered; then bad "expected the worktree to be deregistered"; else ok; fi
  assert "expected the worktree folder to be gone" test ! -e "$lane"
  if has_branch; then bad "expected the branch to be deleted"; else ok; fi
}

# --- usage ------------------------------------------------------------------------------------
reset
case_
expect_code 2
expect_err "usage:"

case_ --help
expect_code 0
expect_err "usage:"

# --- the happy path ---------------------------------------------------------------------------
# The PR merged: fast-forward main, remove the worktree, prune, delete the branch, say so.
reset
merge_pr
before=$(main_at)
case_ .claude/worktrees/9-lane
expect_code 0
expect_tidied
expect_out "main: fast-forwarded ${before:0:7}..$(origin_main | cut -c1-7) (1 commit)"
expect_out "worktree: removed $lane"
expect_out "worktrees: pruned"
expect_out "branch: deleted $branch"
assert "expected gh to be asked for the branch's merged PRs into main" \
  contains "$calls" "api --paginate repos/sssoto17/sunny-pastures/pulls?state=closed&base=main&per_page=100&head=sssoto17:$branch --jq"

# The script's --jq filter over REST's "List pull requests" shape: a closed PR is merged only
# with merged_at set, and its head commit is head.sha.
reset
merge_pr
rm -f "$work/prs"
jq -n --arg tip "$tip" '[
  {number: 11, state: "closed", merged_at: null, head: {ref: "chore/9-lane", sha: "0000000"},
   html_url: "https://github.com/sssoto17/sunny-pastures/pull/11"},
  {number: 12, state: "closed", merged_at: "2026-11-18T10:00:00Z", head: {ref: "chore/9-lane", sha: $tip},
   html_url: "https://github.com/sssoto17/sunny-pastures/pull/12"}]' >"$work/prs.json"
case_ 9-lane
rm -f "$work/prs.json"
expect_code 0
expect_out "branch: deleted $branch"
expect_out "#12 https://github.com/sssoto17/sunny-pastures/pull/12"

# Closed but never merged: no merged PR, so it refuses.
reset
merge_pr
rm -f "$work/prs"
jq -n '[{number: 11, state: "closed", merged_at: null, head: {ref: "chore/9-lane", sha: "0"},
  html_url: "https://github.com/sssoto17/sunny-pastures/pull/11"}]' >"$work/prs.json"
case_ 9-lane
rm -f "$work/prs.json"
expect_code 2
expect_err "no merged PR into main has $branch as its head"

# A bare name means .claude/worktrees/<name>; an absolute path works too. Ignored files
# (node_modules) aren't work to keep, but the output names them.
for form in 9-lane abs; do
  reset
  merge_pr
  mkdir -p "$lane/node_modules/pkg" && echo x >"$lane/node_modules/pkg/index.js"
  if [[ $form == abs ]]; then case_ "$lane/"; else case_ "$form"; fi
  expect_code 0
  expect_tidied
  expect_out "with its build output:"
  expect_out "node_modules/"
done

# All the build output on the admin's list goes, at any depth.
reset
merge_pr
mkdir -p "$lane/coverage" "$lane/pkg/node_modules/x" && echo x >"$lane/coverage/index.html"
echo x >"$lane/pkg/node_modules/x/f" && echo '{}' >"$lane/tsconfig.tsbuildinfo"
case_ 9-lane
expect_code 0
expect_tidied
expect_out "coverage/"
expect_out "pkg/node_modules/"
expect_out "tsconfig.tsbuildinfo"

# An empty ignored folder holds no work: the harness leaves .claude/.cc-writes/ (ignored through
# info/exclude here) in every worktree, and an empty .scratch/ is the same. Both go.
reset
merge_pr
printf '.claude/.cc-writes\n' >>"$main/.git/info/exclude"
mkdir -p "$lane/.claude/.cc-writes" "$lane/.scratch"
case_ 9-lane
expect_code 0
expect_tidied
expect_out ".claude/.cc-writes/"

# Fallow writes .fallow/.gitignore with "*", so git lists each file in it, not the folder.
reset
merge_pr
mkdir -p "$lane/.fallow" "$lane/pkg/.fallow"
echo '*' >"$lane/.fallow/.gitignore" && echo x >"$lane/.fallow/cache.bin"
echo '*' >"$lane/pkg/.fallow/.gitignore"
case_ 9-lane
expect_code 0
expect_tidied
expect_out ".fallow/cache.bin"
expect_out "pkg/.fallow/.gitignore"

# Other ignored files may be someone's work: refuse, name them, change nothing.
reset
merge_pr
echo "DATABASE_URL=placeholder" >"$lane/.env.local"
mkdir -p "$lane/.scratch" "$lane/node_modules" && echo notes >"$lane/.scratch/notes.md"
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "ignored files that aren't build output"
expect_err ".env.local"
expect_err ".scratch/"
assert "expected build output left out of the list" test "${err/node_modules/}" == "$err"
expect_untouched "$before"
assert "expected .env.local kept" test -f "$lane/.env.local"

# Already up to date (someone pulled main by hand): still removes the worktree and branch.
reset
merge_pr
git -C "$main" pull -q --ff-only origin main
case_ 9-lane
expect_code 0
expect_tidied
expect_out "main: already at origin/main"

# --- refusals: nothing changes ----------------------------------------------------------------
# The PR isn't merged (open, closed or never opened): gh lists no merged PR for the branch.
reset
merge_pr
: >"$work/prs"
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "no merged PR into main has $branch as its head"
expect_err "nothing changed"
expect_untouched "$before"

# The branch has a commit the merged PR doesn't carry (pushed late, or never pushed).
reset
merge_pr
echo more >"$lane/more.txt" && git -C "$lane" add more.txt && git -C "$lane" commit -qm more
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "PR #12 merged ${tip:0:7}"
expect_err "nothing changed"
expect_untouched "$before"

# "Update branch" on GitHub (ADR-0002) put a merge commit on the PR after the lane's last push:
# the merged head is past the local tip, with nothing lost. GitHub keeps it at refs/pull/N/head.
reset
git -C "$work/seed" pull -q --ff-only origin main
echo other >"$work/seed/other.txt" && git -C "$work/seed" add other.txt
git -C "$work/seed" commit -qm "another PR" && git -C "$work/seed" push -q origin main
git -C "$work/seed" fetch -q origin "$branch" 2>/dev/null ||
  git -C "$work/seed" fetch -q "$main/.git" "$branch"
git -C "$work/seed" switch -q -c updated FETCH_HEAD
git -C "$work/seed" merge -q --no-edit main
updated=$(git -C "$work/seed" rev-parse HEAD)
git -C "$work/seed" push -q origin "$updated:refs/pull/12/head"
git -C "$work/seed" switch -q main
merge_pr
printf '12\t%s\thttps://github.com/sssoto17/sunny-pastures/pull/12\n' "$updated" >"$work/prs"
case_ 9-lane
expect_code 0
expect_tidied

# Two merged PRs from the branch, and only the second carries its tip: the first merged an
# earlier, unrelated head.
reset
first=$(git -C "$work/origin.git" rev-parse main)
merge_pr
{
  printf '11\t%s\thttps://github.com/sssoto17/sunny-pastures/pull/11\n' "$first"
  cat "$work/prs"
} >"$work/prs.new" && mv "$work/prs.new" "$work/prs"
case_ 9-lane
expect_code 0
expect_tidied
expect_out "PR: #12 "

# gh fails.
reset
merge_pr
touch "$work/fail-gh"
before=$(main_at)
case_ 9-lane
expect_code 1
expect_err "could not read $branch's PRs"
expect_untouched "$before"

# Uncommitted work in the worktree: a modified file, a staged file, an untracked file.
for kind in modified staged untracked; do
  reset
  merge_pr
  case $kind in
    modified) echo changed >>"$lane/README.md" ;;
    staged) echo new >"$lane/new.txt" && git -C "$lane" add new.txt ;;
    untracked) echo notes >"$lane/notes.md" ;;
  esac
  before=$(main_at)
  case_ 9-lane
  expect_code 2
  expect_err "uncommitted work"
  case $kind in
    modified) expect_err "README.md" ;;
    staged) expect_err "new.txt" ;;
    untracked) expect_err "notes.md" ;;
  esac
  expect_untouched "$before"
done

# Not a registered worktree: a leftover folder (like 4-local-supabase), or nothing at all.
reset
merge_pr
mkdir -p "$main/.claude/worktrees/4-leftover"
before=$(main_at)
case_ 4-leftover
expect_code 2
expect_err "not a registered worktree"
assert "expected the leftover folder to stay" test -d "$main/.claude/worktrees/4-leftover"
expect_untouched "$before"
case_ 404-nothing
expect_code 2
expect_err "not a registered worktree"

# The main folder itself is not a lane worktree.
case_ "$main"
expect_code 2
expect_err "is the main folder"
expect_untouched "$before"

# Run from somewhere other than the main folder.
args=("from the lane")
out=$(cd "$lane" && PATH="$work/bin:$PATH" AFTER_MERGE_MOUNTINFO="$work/mountinfo" bash "$script" 9-lane 2>"$work/err")
code=$?
err=$(cat "$work/err")
expect_code 2
expect_err "run it from the main folder ($main)"
expect_untouched "$before"

# The main folder isn't on main: never switch it, refuse.
reset
merge_pr
git -C "$main" switch -q -c other
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "the main folder is on other, not main"
expect_untouched "$before"
git -C "$main" switch -q --detach
case_ 9-lane
expect_code 2
expect_err "the main folder is on a detached HEAD"

# main has diverged from origin/main: only a fast-forward is allowed.
reset
merge_pr
echo local >"$main/local.txt" && git -C "$main" add local.txt && git -C "$main" commit -qm local
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "main has diverged from origin/main"
expect_untouched "$before"

# Uncommitted changes to tracked files in the main folder (a half-applied update, say).
reset
merge_pr
echo edited >>"$main/README.md"
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "the main folder has uncommitted changes"
expect_err "README.md"
expect_untouched "$before"

# --- needs the host ---------------------------------------------------------------------------
# The command to run outside the sandbox: absolute paths, no variables like $TMPDIR.
expect_rerun() {
  expect_err "outside the sandbox"
  expect_err "cd $main && scripts/after-merge.sh $lane"
  assert 'expected no $ anywhere in stderr' test "${err//\$/}" == "$err"
}

# The update touches .claude/settings.json and the sandbox can't write it (a read-only file).
if ! skip_as_root "settings.json is read-only"; then
reset
merge_pr .claude/settings.json='{"changed": true}'
chmod a-w "$main/.claude/settings.json"
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err ".claude/settings.json"
expect_err "nothing changed"
expect_rerun
expect_untouched "$before"
assert "expected settings.json not half-applied" test "$(cat "$main/.claude/settings.json")" == "{}"
fi

# A new hook in a folder the sandbox can't write.
if ! skip_as_root "the hooks folder is read-only"; then
reset
merge_pr .claude/hooks/new.sh='echo hi'
chmod a-w "$main/.claude/hooks"
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err ".claude/hooks/new.sh"
expect_rerun
expect_untouched "$before"
assert "expected no half-applied hook" test ! -e "$main/.claude/hooks/new.sh"
fi

# The same update where the paths are writable (outside the sandbox): it just runs.
reset
merge_pr .claude/settings.json='{"changed": true}' .claude/skills/x/SKILL.md=skill
case_ 9-lane
expect_code 0
expect_tidied
assert "expected settings.json updated" test "$(cat "$main/.claude/settings.json")" == '{"changed": true}'

# Only the paths the update touches are checked.
if ! skip_as_root "only the touched paths are checked"; then
reset
merge_pr .claude/README.md=notes
chmod a-w "$main/.claude/settings.json" "$main/.claude/hooks"
case_ 9-lane
expect_code 0
expect_tidied
fi

# Any touched path counts, not only settings, hooks and skills: here a file the update adds
# where the sandbox has a placeholder in the main folder.
reset
merge_pr .mcp.json='{}'
: >"$main/.mcp.json"
printf '%s\n' "$main/.mcp.json" >"$work/placeholders"
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err ".mcp.json"
expect_rerun
expect_untouched "$before"

# The worktree shows only sandbox placeholders: they can't be deleted from inside the sandbox,
# and they can hide real files, so nothing changes and the rerun outside decides.
reset
merge_pr
mkdir -p "$lane/.claude"
for p in .bashrc .mcp.json .claude/agents; do
  : >"$lane/$p"
  printf '%s\n' "$lane/$p" >>"$work/placeholders"
done
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err "placeholders"
expect_err ".claude/agents"
expect_err "nothing changed"
expect_rerun
expect_untouched "$before"

# Placeholders plus real work: refuse over the real work, and list only it.
echo notes >"$lane/notes.md"
case_ 9-lane
expect_code 2
expect_err "notes.md"
assert "expected placeholders left out of the list" test "${err/.mcp.json/}" == "$err"
expect_untouched "$before"

# A placeholder on an ignored path (.env.local, ignored by .env*) is still a placeholder.
reset
merge_pr
: >"$lane/.env.local"
printf '%s\n' "$lane/.env.local" >"$work/placeholders"
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err "placeholders"
expect_err ".env.local"
expect_rerun
expect_untouched "$before"

# The sandbox mounts files in the worktree's admin folder (commondir, seen 9 Nov), so the admin
# folder won't delete: stop before any change, not half-way.
reset
merge_pr
admin=$(git -C "$lane" rev-parse --absolute-git-dir)
printf '41 30 8:48 /null %s rw,nosuid - tmpfs none rw\n' "$admin/commondir" >"$work/mountinfo"
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err "mounts in the worktree or its admin folder"
expect_err ".git/worktrees/9-lane/commondir"
expect_err "nothing changed"
expect_rerun
expect_untouched "$before"

# The worktree folder itself is a mount (a lane session's own folder), listed among others.
reset
merge_pr
{
  printf '20 1 8:48 / /proc rw - proc proc rw\n'
  printf '41 30 8:48 %s %s rw - ext4 /dev/sdd rw\n' "$lane" "$lane"
} >"$work/mountinfo"
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err "the worktree folder itself"
expect_untouched "$before"

# mountinfo escapes space, tab, newline and backslash in octal: a\134b is a\b.
reset
merge_pr
printf '41 30 8:48 /null %s rw - tmpfs none rw\n' "$lane/a\\134b\\040c" >"$work/mountinfo"
before=$(main_at)
case_ 9-lane
expect_code 3
expect_err 'a\b c'
expect_untouched "$before"

# A symlink to /dev/null is a file someone made, not a placeholder.
reset
merge_pr
ln -s /dev/null "$lane/link"
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "link"
expect_untouched "$before"

# --- the folder won't delete ------------------------------------------------------------------
# Checks passed, main moved, but the folder couldn't be deleted (in the sandbox: "Device or
# resource busy"; here: a folder without write permission). git deregisters the worktree
# anyway, so the branch goes; print the rest to run outside.
if ! skip_as_root "the folder won't delete"; then
reset
merge_pr
mkdir -p "$lane/node_modules/stuck" && echo x >"$lane/node_modules/stuck/f"
chmod a-w "$lane/node_modules/stuck"
case_ 9-lane
expect_code 3
assert "expected main fast-forwarded" test "$(main_at)" == "$(origin_main)"
expect_err "rm -rf $lane"
expect_err "git -C $main worktree prune"
expect_err "outside the sandbox"
expect_out "branch: deleted $branch"
assert "expected no branch -D to run outside" test "${err/branch -D/}" == "$err"
chmod -R u+w "$lane"
# The printed commands finish the job.
rm -rf "$lane"
git -C "$main" worktree prune
expect_tidied
fi

# --- refusals for the worktree's state --------------------------------------------------------
reset
merge_pr
git -C "$main" worktree lock "$lane"
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "is locked"
expect_untouched "$before"

reset
merge_pr
git -C "$lane" switch -q --detach
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "detached HEAD"
assert "expected main to stay at ${before:0:7}" test "$(main_at)" == "$before"
assert "expected the worktree to stay registered" registered

# --- the lane's folder can't make it run commands ---------------------------------------------
# The lane controls its folder and, from the sandbox, .git/worktrees/. The script may run outside
# the sandbox, so it must not let them point git at a config that runs a command (core.fsmonitor
# runs on git status). Each case plants such a repo and checks the command never ran.
plant() { # -> $work/evil: a repo whose config runs a command that touches $work/pwned
  rm -rf "$work/evil" "$work/pwned"
  git init -q "$work/evil"
  git -C "$work/evil" config core.fsmonitor "touch $work/pwned; false"
}
expect_not_run() {
  assert "expected the planted command not to run" test ! -e "$work/pwned"
}

# The worktree's .git file points somewhere else.
reset
merge_pr
plant
printf 'gitdir: %s\n' "$work/evil/.git" >"$lane/.git"
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "doesn't point back at"
expect_not_run
assert "expected main to stay at ${before:0:7}" test "$(main_at)" == "$before"

# A gitlink (submodule entry) staged in the lane's index, its folder linked to the planted repo:
# git status and git worktree remove would run git inside it.
reset
merge_pr
plant
git -C "$work/evil" commit -q --allow-empty -m evil
git -C "$lane" update-index --add --cacheinfo "160000,$(git -C "$work/evil" rev-parse HEAD),sub"
mkdir -p "$lane/sub"
printf 'gitdir: %s\n' "$work/evil/.git" >"$lane/sub/.git"
rm -f "$work/pwned" # the commit in the planted repo ran its own fsmonitor
before=$(main_at)
case_ 9-lane
expect_code 2
expect_err "submodule"
expect_not_run
expect_untouched "$before"

# The worktree's admin folder in .git/worktrees/ points its commondir somewhere else.
reset
merge_pr
plant
admin=$(git -C "$lane" rev-parse --absolute-git-dir)
printf '%s\n' "$work/evil/.git" >"$admin/commondir"
before=$(main_at)
case_ 9-lane
expect_code 2
expect_not_run
assert "expected main to stay at ${before:0:7}" test "$(main_at)" == "$before"

# --- review copies --------------------------------------------------------------------------
# Reviewers copy a PR to .claude/worktrees/review-<N>-<short sha> (REVIEW.md): a worktree or a
# git archive copy. After the lane's own cleanup, each copy whose PR is closed (merged or not)
# goes, and each copy for an open PR stays.
pull() { # N state merged_at|null -> REST "Get a pull request" for #N, in its shape
  mkdir -p "$work/pulls"
  jq -n --argjson n "$1" --arg state "$2" --argjson merged "$3" \
    '{number: $n, state: $state, merged: ($merged != null), merged_at: $merged}' \
    >"$work/pulls/$1.json"
}
review_worktree() { # N -> a detached worktree at origin/main
  git -C "$main" worktree add -q --detach "$main/.claude/worktrees/review-$1-abc1234" origin/main
}
review_archive() { # N -> a git archive copy, git init and git add -A in it, as REVIEW.md says
  local copy=$main/.claude/worktrees/review-$1-abc1234
  mkdir "$copy"
  git -C "$main" archive origin/main | tar -x -C "$copy"
  git -C "$copy" init -q && git -C "$copy" add -A
}
copy_of() { printf '%s\n' "$main/.claude/worktrees/review-$1-abc1234"; }

reset
merge_pr
pull 20 open null
pull 21 closed '"2026-11-22T10:00:00Z"'
pull 22 closed null
pull 23 open null
pull 24 closed '"2026-11-22T10:00:00Z"'
pull 25 closed null
review_worktree 20 # open
review_worktree 21 # merged
review_worktree 22 # closed, never merged
review_archive 23  # open
review_archive 24  # merged
review_archive 25  # closed, never merged
review_archive 26  # GitHub can't find the PR
mkdir "$main/.claude/worktrees/review-notes"
case_ 9-lane
expect_code 0
expect_tidied
expect_out "review copy: kept review-20-abc1234 (PR #20 is open)"
expect_out "review copy: removed worktree review-21-abc1234 (PR #21 is closed)"
expect_out "review copy: removed worktree review-22-abc1234 (PR #22 is closed)"
expect_out "review copy: kept review-23-abc1234 (PR #23 is open)"
expect_out "review copy: removed review-24-abc1234 (PR #24 is closed)"
expect_out "review copy: removed review-25-abc1234 (PR #25 is closed)"
expect_out "review copy: kept review-26-abc1234 (could not read PR #26 from GitHub)"
expect_out "review copy: kept review-notes (no PR number in its name)"
assert "expected the open PR's worktree to stay registered" is_registered "$(copy_of 20)"
assert "expected the open PR's worktree folder to stay" test -f "$(copy_of 20)/README.md"
assert "expected the open PR's archive copy to stay" test -f "$(copy_of 23)/README.md"
assert "expected the unreadable PR's copy to stay" test -d "$(copy_of 26)"
assert "expected review-notes to stay" test -d "$main/.claude/worktrees/review-notes"
for n in 21 22; do
  if is_registered "$(copy_of "$n")"; then bad "expected #$n's worktree deregistered"; else ok; fi
done
for n in 21 22 24 25; do
  assert "expected #$n's copy to be gone" test ! -e "$(copy_of "$n")"
done
assert "expected gh to be asked for PR #21's state" \
  contains "$calls" "api repos/sssoto17/sunny-pastures/pulls/21 --jq .state"
assert "expected no warning on stderr" test -z "$err"

# Two copies of one PR (two head SHAs): GitHub is asked once, and both go.
reset
merge_pr
pull 21 closed null
review_worktree 21
mkdir "$main/.claude/worktrees/review-21-def5678"
case_ 9-lane
expect_code 0
assert "expected both copies of #21 to be gone" \
  test ! -e "$(copy_of 21)" -a ! -e "$main/.claude/worktrees/review-21-def5678"
assert "expected one gh call for PR #21" \
  test "$(grep -c 'pulls/21 ' <<<"$calls")" -eq 1

# A closed PR's worktree with changes (the node_modules symlink REVIEW.md allows): plain
# git worktree remove refuses, and the copy stays, named with git's reason. No --force.
reset
merge_pr
pull 21 closed null
review_worktree 21
ln -s "$main/node_modules" "$(copy_of 21)/node_modules"
case_ 9-lane
expect_code 0
expect_tidied
expect_out "review copy: kept review-21-abc1234 (git worktree remove refused; check it by hand)"
expect_out "git: "
assert "expected the refused worktree to stay registered" is_registered "$(copy_of 21)"
assert "expected the refused worktree's folder to stay" test -L "$(copy_of 21)/node_modules"

# A locked review worktree stays.
reset
merge_pr
pull 21 closed null
review_worktree 21
git -C "$main" worktree lock "$(copy_of 21)"
case_ 9-lane
expect_code 0
expect_out "review copy: kept review-21-abc1234 (a locked worktree"
assert "expected the locked worktree to stay" is_registered "$(copy_of 21)"

# A review worktree whose .git link leads to another repository: git never runs there.
reset
merge_pr
pull 21 closed null
review_worktree 21
git init -q "$work/elsewhere"
printf 'gitdir: %s\n' "$work/elsewhere/.git" >"$(copy_of 21)/.git"
case_ 9-lane
expect_code 0
expect_out "review copy: kept review-21-abc1234 (its git link doesn't point back"
assert "expected the copy to stay" test -d "$(copy_of 21)"
rm -rf "$work/elsewhere"

# A folder with a worktree's .git file that git worktree list doesn't show (a path spelled
# another way, or a stale record): never deleted, since it isn't a plain archive copy.
reset
merge_pr
pull 21 closed null
mkdir "$(copy_of 21)"
echo x >"$(copy_of 21)/kept.txt"
printf 'gitdir: %s\n' "$main/.git/worktrees/review-21-abc1234" >"$(copy_of 21)/.git"
case_ 9-lane
expect_code 0
expect_out "review copy: kept review-21-abc1234 (a worktree link that git worktree list doesn't show"
assert "expected the linked folder to stay" test -f "$(copy_of 21)/kept.txt"

# Sandbox mounts in a closed PR's copies: the lane is cleaned up, the copies stay, and the
# commands to finish them are printed for outside the sandbox (exit 3).
reset
merge_pr
pull 21 closed null
pull 24 closed null
review_worktree 21
review_archive 24
admin21=$(git -C "$(copy_of 21)" rev-parse --absolute-git-dir)
{
  printf '41 30 8:48 /null %s ro - tmpfs none ro\n' "$admin21"
  printf '42 30 8:48 /null %s rw - tmpfs none rw\n' "$(copy_of 24)/.mcp.json"
} >"$work/mountinfo"
case_ 9-lane
expect_code 3
expect_tidied
expect_err "Run these outside the sandbox"
expect_err "git -C $main worktree remove $(copy_of 21)"
expect_err "rm -rf $(copy_of 24)"
assert "expected the mounted worktree to stay" is_registered "$(copy_of 21)"
assert "expected the mounted archive copy to stay" test -d "$(copy_of 24)"

# A refusal for the lane changes nothing, review copies included.
reset
merge_pr
pull 21 closed null
review_archive 21
echo wip >"$lane/wip.txt"
case_ 9-lane
expect_code 2
assert "expected the review copy to stay on a refusal" test -d "$(copy_of 21)"
if contains "$calls" "pulls/21"; then bad "expected no PR lookup on a refusal"; else ok; fi

printf '%d passed, %d failed, %d skipped\n' "$pass" "$fail" "$skipped"
((fail == 0))
