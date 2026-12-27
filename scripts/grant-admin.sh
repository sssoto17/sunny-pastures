#!/usr/bin/env bash
# Gives one account the admin role (MUST-16.5; #339, #877; ADR-0007, section 4): sets
# `app_metadata.role` to "admin" through the Supabase Auth admin API. Nothing else sets it. For the
# admin to run, never an agent on a hosted project. The account's token carries the role once it
# refreshes (up to 1 h, or sign in again).
# Reads SUPABASE_URL and SUPABASE_SECRET_KEY (the project's secret key, or the legacy service_role
# key) from the environment, never from .env. It prints neither, nor Auth's answer, which can hold
# the account's email; the key reaches curl on stdin, never in argv, which `ps` shows.
# How to run it: supabase/README.md, "The admin role". Tests: scripts/grant-admin.test.sh.
set +x # a caller's `bash -x` would trace the key
set -euo pipefail

die() { # code message
  printf 'grant-admin: %s\n' "$2" >&2
  exit "$1"
}

(($# == 1)) || die 2 "usage: scripts/grant-admin.sh <user-id>"
[[ $1 =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] || die 2 "the user id must be a lower-case UUID"
[[ -n ${SUPABASE_URL:-} ]] || die 2 "SUPABASE_URL is not set"
[[ -n ${SUPABASE_SECRET_KEY:-} ]] || die 2 "SUPABASE_SECRET_KEY is not set"
# The key goes to this host, so only over TLS or to this machine.
[[ $SUPABASE_URL =~ ^(https://[A-Za-z0-9.-]+|http://(127\.0\.0\.1|localhost))(:[0-9]+)?/?$ ]] ||
  die 2 "SUPABASE_URL must be an https origin, or http on 127.0.0.1 or localhost"
[[ $SUPABASE_SECRET_KEY =~ ^[A-Za-z0-9._-]+$ ]] || die 2 "SUPABASE_SECRET_KEY is not shaped like a key"

headers="apikey: $SUPABASE_SECRET_KEY"
# A legacy key is a JWT, which Auth reads as a bearer token; a secret key goes in `apikey` only.
[[ $SUPABASE_SECRET_KEY != eyJ* ]] || headers+=$'\n'"Authorization: Bearer $SUPABASE_SECRET_KEY"

# -q: no ~/.curlrc, which could turn on a verbose log. Auth merges app_metadata, so other keys stay.
status=$(printf '%s\n' "$headers" | curl -q -s -o /dev/null -w '%{http_code}' --max-time 30 \
  -X PUT -H @- -H 'Content-Type: application/json' -d '{"app_metadata":{"role":"admin"}}' \
  "${SUPABASE_URL%/}/auth/v1/admin/users/$1" 2>/dev/null) || die 1 "couldn't reach Supabase Auth"

case $status in
  200) echo "grant-admin: $1 is now an admin, once its token refreshes" ;;
  401 | 403) die 1 "Auth refused SUPABASE_SECRET_KEY (HTTP $status)" ;;
  404) die 1 "no account $1 in this project" ;;
  *) die 1 "Auth answered HTTP $status; the role may not be set" ;;
esac
