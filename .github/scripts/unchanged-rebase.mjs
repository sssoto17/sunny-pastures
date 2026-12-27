// unchanged-rebase.mjs: whether a PR's new head is its old one rebased with nothing changed, so
// `guard / code-owned` can carry the admin's sign-off over (ADR-0002, area 2, "Solo-admin
// approvals", decision 3). Both must hold:
// 1. The new head's tree is exactly the one git makes by moving the old change onto the new base
//    with no conflict. A resolved conflict, an extra edit or a hunk that landed elsewhere differs.
// 2. The lines the change adds and removes are the same ones. Without this, a change `main` already
//    took in part would pass as a smaller diff than the one signed off.
// It reads git objects in a repo of its own, with no checkout, so the PR's code never runs and its
// .gitattributes is never read.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CannotRun } from "./diff.mjs";

/**
 * Null when `now` is `then` rebased with nothing changed, else why not, in words for the admin.
 * Each is `{ base, head }`, two commit SHAs, `base` being the merge base the PR's diff starts from.
 * `url` is the repo to fetch them from. Throws CannotRun when git can't read or compare them.
 */
export const whyChanged = (url, then, now) => {
	const dir = mkdtempSync(join(tmpdir(), "unchanged-rebase-"));
	const git = (args, { conflicts = false } = {}) => {
		try {
			return execFileSync("git", ["-C", dir, ...args], {
				encoding: "latin1", // bytes, so two different files never decode to the same text
				stdio: ["ignore", "pipe", "pipe"],
				maxBuffer: 256 * 1024 * 1024,
				timeout: 90_000,
			});
		} catch (e) {
			if (conflicts && e.status === 1) return null;
			throw new CannotRun(`git ${args[0]} failed (exit ${e.status ?? e.code})`);
		}
	};
	const linesOf = ({ base, head }) =>
		git(["diff-tree", "-p", "--unified=0", "--binary", "--full-index", "--no-renames", base, head])
			// Where a hunk sits and the blobs' ids move with the base; the file modes stay.
			.replace(/^@@ .*$/gm, "@@")
			.replace(/^index [0-9a-f]+\.\.[0-9a-f]+/gm, "index");
	try {
		git(["init", "-q", "--bare"]);
		const commits = [...new Set([then.base, then.head, now.base, now.head])];
		// One commit deep: the merge base is given, so no history is needed.
		git(["fetch", "-q", "--no-tags", "--depth=1", url, ...commits]);

		const merged = git(
			["merge-tree", "--write-tree", `--merge-base=${then.base}`, now.base, then.head],
			{ conflicts: true },
		);
		if (merged === null) return "moving the signed-off change onto the new base conflicts";
		if (merged.trim() !== git(["rev-parse", `${now.head}^{tree}`]).trim())
			return "the new head isn't the signed-off change moved onto the new base";
		if (linesOf(then) !== linesOf(now)) return "the PR's diff adds or removes other lines";
		return null;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
};
