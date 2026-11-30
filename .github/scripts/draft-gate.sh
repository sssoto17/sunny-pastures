#!/usr/bin/env bash
# The draft gate's one step (#358, #460; ADR-0002, area 2, "Stacks"), shared by the `gate` job of
# ci.yml, security.yml and pr-body.yml: writes the PR's live draft state, not the payload's, to
# GITHUB_OUTPUT as draft=<true|false>. On any event but pull_request, or when the read fails,
# `draft` stays empty and every job runs: it fails open toward CI.
# The workflows run the default branch's copy, never the PR's, so a PR can't skip its own checks.
# Inputs (env): GH_TOKEN, PR, GITHUB_EVENT_NAME, GITHUB_REPOSITORY, GITHUB_OUTPUT. Exit code: 0.
# Tests: .github/scripts/tests/draft-gate.test.mjs
#
# Cost (#460, measured 29 Nov 2026 with the Actions jobs API on the #449-#453 stack): the 20 gate
# jobs that completed on #449, #450, #452 and #453 ran 2 to 8 s each. It is a runner job of its own
# per workflow run, so on a private repo each would bill a minimum of 1 minute, three per push
# (the default-branch checkout adds seconds, not a minute); this repo is public, where standard
# runners bill nothing. Folding the gate into an existing job isn't worth it while that holds:
# every job needs its output before it starts, so no job can carry it without each job reading
# the state itself, which is the copy this script replaced.
set -uo pipefail

draft=""
if [[ ${GITHUB_EVENT_NAME:-} == pull_request ]]; then
  if draft=$(gh api "repos/$GITHUB_REPOSITORY/pulls/$PR" --jq .draft); then
    echo "PR #$PR draft: $draft"
  else
    # gh can print a value and still fail; a failed read must never leave it behind.
    draft=""
    echo "::warning title=draft gate::couldn't read PR #$PR; the jobs run"
  fi
fi
echo "draft=$draft" >>"$GITHUB_OUTPUT"
