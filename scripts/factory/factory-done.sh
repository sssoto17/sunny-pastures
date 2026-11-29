#!/usr/bin/env bash
# Wakes the sweep at the end of a `/factory` run (#723; ADR-0012, section 1): one
# `repository_dispatch` with event type `factory-done`. sweep.yml wakes on it and ends the run's
# `factory:working` claim; it never reads a payload, so none is sent. finish.sh calls this once, at
# the run's end, however the run ends: a PR opened, a triage stop, a failure. (A later edit of the
# plan comment's Report is harmless: the sweep reads labels and PRs, not the comment.)
# A send that fails is tried again, 3 tries in all: the sweep is level-triggered (ADR-0012,
# Patterns), so a wake that lands twice costs one extra sweep, and a lost one leaves the claim
# until the 3-hour cap (D7).
# REST only (`gh api`): the cloud proxy refuses GraphQL, and the routine runs in the cloud.
# Usage: scripts/factory/factory-done.sh. Exit codes: 0 sent, 1 not sent, 2 bad arguments.
# FACTORY_DONE_WAIT (seconds, default 5) is the pause between tries; the tests set 0.
# Tests: scripts/factory/factory-done.test.sh. Needs bash 4+ and an authenticated gh.
set -uo pipefail

P=repos/sssoto17/sunny-pastures

(($# == 0)) || {
  echo "usage: scripts/factory/factory-done.sh" >&2
  exit 2
}

for try in 1 2 3; do
  if gh api -X POST "$P/dispatches" -f event_type=factory-done --silent; then
    echo "factory-done: sent" >&2
    exit 0
  fi
  ((try < 3)) && sleep "${FACTORY_DONE_WAIT:-5}"
done
echo "factory-done: not sent after 3 tries; the sweep frees the claim at the 3-hour cap" >&2
exit 1
