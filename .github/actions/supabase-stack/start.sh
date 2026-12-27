#!/usr/bin/env bash
# Starts the local Supabase stack on a CI runner, for the supabase-stack action. EXCLUDE is the
# action's input. The stack's ports (supabase/config.toml, 55320 to 55329) sit in Linux's range for
# outgoing connections (32768 to 60999), so any connection the runner opens can hold one, and the
# start then fails with "failed to bind host port ... address already in use" (#1384).
# So the ports are first reserved, which keeps new connections off them, and one failed start is
# tried again, for a port that was taken before that. A stack that fails twice fails the job.
# Tests: .github/scripts/tests/supabase-stack-start.test.mjs
set -euo pipefail

key=net.ipv4.ip_local_reserved_ports
reserved=$(sysctl -n "$key" 2>/dev/null || true)
sudo sysctl -q -w "$key=${reserved:+$reserved,}55320-55329" ||
  echo "::warning title=supabase-stack::Couldn't reserve the stack's ports; starting without."

# db:start lists the stack's URLs (password hidden) on stdout; #382 asks for no URL in the log, so
# stdout is dropped. A failure still shows the CLI's output, redacted, on stderr.
start() { pnpm db:start --exclude "$EXCLUDE" > /dev/null; }

if ! start; then
  echo "::warning title=supabase-stack::The Supabase stack didn't start; trying once more."
  # Whatever the failed start left. Its output isn't redacted, so none of it is shown (#382).
  supabase stop --no-backup > /dev/null 2>&1 || true
  sleep 10
  start
fi
echo "The Supabase stack is up (excluded: $EXCLUDE)."
