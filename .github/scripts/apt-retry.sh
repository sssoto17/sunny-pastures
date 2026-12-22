#!/usr/bin/env bash
# Runs a command that installs apt packages on a GitHub-hosted runner, at most twice, each run under
# a time limit. It covers the two ways the apt step failed `ci / ui` and `ci / scripts` before any
# test ran (#1384):
#   - packages.microsoft.com, a source the image adds, answered 403, which fails `apt-get update`
#     (PRs #1096 and #1115). No job installs from it, so it is removed first.
#   - azure.archive.ubuntu.com served about 200 KB/s until the job hit its own time limit (PRs #1120
#     and #1316). apt changes mirror only on an error, never on a slow one, so the first run is
#     stopped at its limit and the second runs without that mirror. apt keeps finished downloads.
# Run it as root, so the limit can stop apt too (a user can't signal a sudo child):
#   sudo env "PATH=$PATH" bash .github/scripts/apt-retry.sh <first limit, s> <second limit, s> <command> [args]
# Tests: .github/scripts/tests/apt-retry.test.mjs, with APT_DIR in place of /etc/apt.
set -uo pipefail

if (($# < 3)) || [[ ! $1 =~ ^[1-9][0-9]*$ || ! $2 =~ ^[1-9][0-9]*$ ]]; then
  echo "usage: apt-retry.sh <first limit, s> <second limit, s> <command> [args]" >&2
  exit 2
fi
first=$1 second=$2
shift 2

apt_dir=${APT_DIR:-/etc/apt}
export DEBIAN_FRONTEND=noninteractive

# The image's source files, .list or deb822 .sources; one that isn't there is nothing to remove.
grep -rlF packages.microsoft.com "$apt_dir/sources.list.d" 2>/dev/null | while IFS= read -r file; do
  rm -f -- "$file"
  echo "apt-retry: removed the source ${file##*/} (packages.microsoft.com)"
done

# timeout puts the command in its own process group and signals all of it; -k for an apt that stays.
timeout -k 10 "$first" "$@"
code=$?
((code == 0)) && exit 0

why="failed with exit code $code"
((code == 124 || code == 137)) && why="was stopped at its limit of $first s"
echo "::warning title=apt-retry::The apt step $why; trying once more without the Azure mirror."
# The image's mirror list (runner-images, configure-apt-sources.sh); archive.ubuntu.com is next in it.
if [[ -f $apt_dir/apt-mirrors.txt ]]; then
  sed -i '/azure\.archive\.ubuntu\.com/d' "$apt_dir/apt-mirrors.txt"
fi
# A run stopped while dpkg was unpacking leaves packages half configured, which apt refuses to pass.
dpkg --configure -a

timeout -k 10 "$second" "$@"
code=$?
((code == 0)) || echo "::error title=apt-retry::The apt step failed twice (last exit code $code; 124 or 137 is the limit of $second s)."
exit "$code"
