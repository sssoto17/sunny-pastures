#!/usr/bin/env bash
# Puts one PR on the shared preview address, on demand, so the admin can play a UI build before it
# merges (ADR-0002, area 4, "Git deploys"). Vercel builds the fixed branch `preview` and no PR
# branch, so a try costs one deployment, not one per push (#1110). This takes the PR's head (a
# stack's tip carries the parts below it), merges it with main without touching the working tree,
# commits the result on top of `preview` and pushes that branch, always a fast-forward. Then it
# waits for Vercel's deployment and prints the address.
# It pushes `preview` and nothing else, so it can't reach main, release or production. The build
# runs on the staging database, whose schema follows main, so a PR whose migration isn't on main
# yet is refused: merge the migration first, in a PR of its own.
# Pattern: a deploy branch as a slot, one build at a time. Rejected: an opt-in branch pattern (a
# stack deploys every part), `vercel deploy` (needs a Vercel token in every lane), and force-pushing
# the PR's head (force pushes are denied, and the head may predate vercel.json's `preview` entry).
# REST only (`gh api`). Tests: scripts/preview.test.sh. Needs bash 4+, git 2.38+ and an
# authenticated gh.
set -euo pipefail
shopt -s inherit_errexit

P=repos/sssoto17/sunny-pastures
# Vercel's address for the branch: <project>-git-<branch>-<scope>.vercel.app.
ADDRESS=https://sunny-pastures-git-preview-sotos-playground.vercel.app
TIMEOUT=${PREVIEW_TIMEOUT:-600} POLL=${PREVIEW_POLL:-10}

usage() {
  cat >&2 <<'USAGE'
usage: scripts/preview.sh [--replace] [--dry-run] <PR number>

  Builds the PR, merged with main, on the shared preview address and prints that address once
  Vercel is done. For a stack, give the top part's number.
  --replace  take the address over from another PR that is still open; it doesn't know stacks,
             so another part of the same stack needs this too
  --dry-run  check everything, push nothing
PREVIEW_TIMEOUT (seconds, default 600) bounds the wait for Vercel.
Exit codes: 0 it is on the preview; 1 git, GitHub or the build failed; 2 refused, nothing pushed.
USAGE
}

die() { # code message
  printf 'preview: %s\n' "$2" >&2
  exit "$1"
}

replace=0 dry=0 pr=""
while (($#)); do
  case $1 in
    -h | --help) usage; exit 0 ;;
    --replace) replace=1 ;;
    --dry-run) dry=1 ;;
    *)
      [[ -z $pr && $1 =~ ^#?([1-9][0-9]*)$ ]] || { usage; exit 2; }
      pr=${BASH_REMATCH[1]}
      ;;
  esac
  shift
done
[[ -n $pr ]] || { usage; exit 2; }

row=$(gh api "$P/pulls/$pr" --jq '[.state, .head.sha, (.head.repo.full_name // "")] | join(" ")') ||
  die 1 "can't read #$pr"
read -r state head source <<<"$row"
[[ $state == open ]] || die 2 "#$pr is $state; only an open PR goes on the preview"
[[ repos/$source == "$P" ]] || die 2 "#$pr comes from a fork; its code doesn't go on the preview"

git fetch --quiet origin main || die 1 "can't fetch main"
main=$(git rev-parse FETCH_HEAD)
git fetch --quiet origin "$head" || die 1 "can't fetch #$pr's head"
tip=""
found=$(git ls-remote origin refs/heads/preview) || die 1 "can't read the preview branch"
if [[ -n $found ]]; then
  git fetch --quiet origin refs/heads/preview || die 1 "can't fetch the preview branch"
  tip=$(git rev-parse FETCH_HEAD)
fi

if ! merged=$(git merge-tree --write-tree --name-only "$main" "$head" 2>&1); then
  die 2 "#$pr doesn't merge cleanly with main; update its branch first:
$merged"
fi
tree=${merged%%$'\n'*}

migrations=$(git diff --name-only "$main" "$tree" -- supabase/migrations)
[[ -z $migrations ]] || die 2 "#$pr changes migrations that staging doesn't have, and the preview \
runs on staging's database. Merge them to main first, in a PR of their own:
$migrations"

if [[ -n $tip ]]; then
  subject=$(git log -1 --format=%s "$tip")
  if [[ $subject =~ ^preview:\ \#([0-9]+)\  && ${BASH_REMATCH[1]} != "$pr" ]]; then
    other=${BASH_REMATCH[1]}
    was=$(gh api "$P/pulls/$other" --jq .state) || die 1 "can't read #$other, which is on the preview"
    if [[ $was == open ]] && ((!replace)); then
      die 2 "#$other is on the preview and still open. Once the admin is done with it, or it's a \
lower part of this stack, run again with --replace"
    fi
  fi
fi

if [[ -n $tip && $(git rev-parse "$tip^{tree}") == "$tree" ]]; then
  commit=$tip
  echo "preview: this build is already on the preview branch" >&2
elif ((dry)); then
  echo "preview: #$pr at ${head:0:7} can go on the preview; nothing pushed" >&2
  exit 0
else
  commit=$(git commit-tree "$tree" -p "${tip:-$main}" \
    -m "preview: #$pr at ${head:0:7} on main ${main:0:7}")
  git push --quiet origin "$commit:refs/heads/preview" ||
    die 1 "the push to the preview branch failed; if another lane pushed first, run this again"
  echo "preview: pushed #$pr at ${head:0:7}; waiting for Vercel" >&2
fi
((!dry)) || exit 0

# Vercel reports each build as a GitHub deployment of the commit.
start=$SECONDS
while :; do
  result=""
  id=$(gh api "$P/deployments?sha=$commit&environment=Preview" --jq '.[0].id // empty' 2>/dev/null) || id=""
  if [[ -n $id ]]; then
    result=$(gh api "$P/deployments/$id/statuses" --jq '.[0] | "\(.state) \(.target_url)"' 2>/dev/null) || result=""
  fi
  case $result in
    success\ *) break ;;
    failure\ * | error\ *)
      die 1 "Vercel's build of #$pr failed: ${result#* }. A build that failed for Vercel's own reasons is redeployed from its dashboard" ;;
  esac
  ((SECONDS - start < TIMEOUT)) || die 1 "no finished Vercel deployment of ${commit:0:7} after \
${TIMEOUT}s; check Vercel's dashboard (the daily deployment limit, or nothing under apps/ or packages/ changed)"
  sleep "$POLL"
done
echo "preview: #$pr at ${head:0:7} is on the preview" >&2
echo "$ADDRESS"
