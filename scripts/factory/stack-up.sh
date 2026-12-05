#!/usr/bin/env bash
# Starts the Docker daemon and the local Supabase stack for a `/factory` run, only when the run's
# route requires `db:start` (#723; ADR-0012, section 3, D15: the server row, and any route with a
# browser step, #820). The routine's setup
# script can't leave a daemon running (its cache keeps files, not processes; admin-setup.md,
# step 2), so the run starts one here, before the build, and again after the build's second route
# if that one adds `db:start`. Idempotent: a daemon that answers isn't started twice, and
# `pnpm db:start` on a running stack leaves it up.
# The daemon is the one process a run leaves running: it is started detached, its output in
# $TMPDIR/factory-dockerd.log, and this waits until `docker info` answers.
# Usage: scripts/factory/stack-up.sh [--mode <m>] [--labels <a,b>] [--base <ref>]
#        scripts/factory/stack-up.sh <route-json-file|->
# With flags or no argument it runs `node .github/scripts/factory-route.mjs route` with them itself,
# as an argument list, from the current folder (a factory run can call it by its path; the
# self-edit guard refuses a pipe from the route CLI, #766). Otherwise the input is the JSON
# `factory-route.mjs route` prints, from the file or stdin. Only its `steps` list is read.
# Its last line says what it started, or that the route needs nothing (`pnpm db:start` prints too). Exit codes: 0 done or not
# needed, 1 the daemon or the stack didn't start (stderr says which), 2 not a route, flags out of
# the guard's rule, or the route CLI refused.
# STACK_UP_TIMEOUT (seconds, default 60) bounds the wait for the daemon; STACK_UP_POLL the pause.
# Tests: scripts/factory/stack-up.test.sh. Needs bash 4+ and jq.
set -uo pipefail

usage() {
  echo "usage: scripts/factory/stack-up.sh [--mode <m>] [--labels <a,b>] [--base <ref>]" >&2
  echo "       scripts/factory/stack-up.sh <route-json-file|->" >&2
  exit 2
}

if (($# == 0)) || [[ $1 == --* ]]; then
  # The flags the self-edit guard lets through on the CLI itself, checked here too: a run calls
  # this script by its path, which the guard allows whatever its arguments, and a value such as
  # `--base --output=x` would reach `git diff` as an option that writes a file (#766). The same
  # rule as route_val and route_re in .claude/hooks/factory-self-edit-guard.sh: change both.
  value_re='^[A-Za-z0-9_.,:/][A-Za-z0-9_.,:/-]*$'
  seen=' '
  for ((i = 1; i <= $#; i += 2)); do
    flag=${!i} j=$((i + 1))
    ((j <= $#)) || usage
    value=${!j}
    [[ $value =~ $value_re && $value != *..* && $seen != *" $flag "* ]] || usage
    seen+="$flag "
    case $flag in
      --mode) [[ $value =~ ^(issue|revise|conflict)$ ]] || usage ;;
      --labels | --base) ;;
      *) usage ;;
    esac
  done
  # The route CLI next to this script, by the repo this script is in.
  cli="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.github/scripts/factory-route.mjs"
  json=$(node "$cli" route "$@") || {
    echo "stack-up: factory-route.mjs route failed (its message is above)" >&2
    exit 2
  }
elif (($# != 1)); then
  usage
elif [[ $1 == - ]]; then
  json=$(cat)
else
  [[ -f $1 ]] || usage
  json=$(cat -- "$1")
fi
needs=$(jq -r '.steps | if type == "array" then any(. == "db:start") else error end' <<<"$json" 2>/dev/null) || {
  echo "stack-up: the input isn't a route (no steps list): pass what factory-route.mjs route prints" >&2
  exit 2
}

if [[ $needs != true ]]; then
  echo "stack-up: not needed (the route has no db:start)"
  exit 0
fi

if ! docker info >/dev/null 2>&1; then
  log=${TMPDIR:-/tmp}/factory-dockerd.log
  command -v dockerd >/dev/null || {
    echo "stack-up: no dockerd on PATH: the environment's setup script installs Docker" >&2
    exit 1
  }
  setsid dockerd >"$log" 2>&1 </dev/null &
  start=$SECONDS
  until docker info >/dev/null 2>&1; do
    if ((SECONDS - start >= ${STACK_UP_TIMEOUT:-60})); then
      echo "stack-up: the Docker daemon didn't answer within ${STACK_UP_TIMEOUT:-60} s; its log: $log" >&2
      exit 1
    fi
    sleep "${STACK_UP_POLL:-2}"
  done
fi

pnpm db:start || {
  echo "stack-up: pnpm db:start failed (its output is above)" >&2
  exit 1
}
echo "stack-up: Docker and the local stack are up"
