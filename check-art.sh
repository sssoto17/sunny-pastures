#!/usr/bin/env bash
# Fails if any file holds a raster image or a raster data URI. This repo is public and the art packs
# are licensed for the game only, so no real art may reach this branch, in any commit.
#   ./check-art.sh             the files in this folder
#   ./check-art.sh --commits   every file in every commit of HEAD (or of the revs given after it)
# It refuses: raster file extensions; any binary file (this branch is text only, so an image under
# another name fails too); raster data URIs; and the base64 of a PNG, WebP, JPEG or GIF header.
set -euo pipefail
cd "$(dirname "$0")"

ext='\.(png|webp|jpe?g|jfif|gif|avif|bmp|ico|tiff?|heic|psd)$'
uri='data:image/(x-)?(png|webp|jpe?g|gif|avif|bmp|icon|vnd|tiff|heic)'
head='(iVBORw0[K]Gg|UklGR[A-Za-z0-9+/]{3}|/9j/[0-9A-Za-z+/]{20}|R0lGOD[dl])'
failed=0
checked=0

# check <label> <path in the tree> <file to read>
check() {
	local why=""
	checked=$((checked + 1))
	if grep -qiE "$ext" <<<"$2"; then
		why="raster file extension"
	elif [[ -s $3 ]] && ! LC_ALL=C grep -qI '' "$3"; then
		why="binary file"
	elif LC_ALL=C grep -qiE "$uri" "$3"; then
		why="raster data URI"
	elif LC_ALL=C grep -qE "$head" "$3"; then
		why="base64 of a raster image"
	fi
	if [[ -n $why ]]; then
		echo "FAIL $1: $why" >&2
		failed=1
	fi
}

if [[ ${1:-} == --commits ]]; then
	shift
	revs=("${@:-HEAD}")
	tmp=$(mktemp)
	list=$(mktemp)
	trap 'rm -f "$tmp" "$list"' EXIT
	commits=$(git rev-list "${revs[@]}")
	[[ -n $commits ]] || { echo "FAIL no commits to check" >&2; exit 1; }
	# Each path-and-blob pair once, however many commits hold it.
	while read -r c; do git ls-tree -r "$c"; done <<<"$commits" | sort -u >"$list"
	while IFS=$'\t' read -r meta path; do
		read -r _ type blob <<<"$meta"
		[[ $type == blob ]] || { echo "FAIL $path: not a file ($type)" >&2; failed=1; continue; }
		git cat-file blob "$blob" >"$tmp"
		check "$path (blob ${blob:0:8})" "$path" "$tmp"
	done <"$list"
	what="$checked files in $(wc -l <<<"$commits") commit(s)"
else
	skipped=0
	while IFS= read -r -d '' f; do
		# Claude Code's sandbox puts unreadable placeholders (.env, .claude/…) in the folder it works in.
		if head -c1 "$f" >/dev/null 2>&1; then
			check "$f" "$f" "$f"
		elif git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
			echo "FAIL $f: tracked but unreadable" >&2
			failed=1
		else
			skipped=$((skipped + 1))
		fi
	done < <(find . -name .git -prune -o -type f -print0)
	what="$checked files in the working tree"
	[[ $skipped -eq 0 ]] || what+=", $skipped unreadable untracked skipped"
fi

[[ $checked -gt 0 ]] || { echo "FAIL nothing was checked" >&2; exit 1; }
if [[ $failed -ne 0 ]]; then
	echo "check-art: raster art found, do not push ($what)" >&2
	exit 1
fi
echo "check-art: no raster art ($what)"
