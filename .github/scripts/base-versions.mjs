// base-versions.mjs: the rules versions the change is compared with, for the rules-version check's
// "frozen once it is on main" test (ADR-0006, section 2; #1448). Vitest runs `setup` once, before the
// tests (vitest.config.mts, `globalSetup`), and the test reads the result with inject("baseVersions").
//
// The base is the merge base of HEAD with $SINCE, which `ci / test` sets: `origin/main` for a PR,
// `origin/release` for a PR into release and the commit before a push. Unset, it is `origin/main`.
// The base's own sim code is taken from git into a temporary folder and run there, so the result is
// each version's content as the base has it, whether or not its `contentHash` was recorded.
//
// It never throws: a base it can't read is provided as an `error`, which fails that one test and no
// other. Only a copy of the repo without git (the hand-in's zip) has nothing to compare with.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { isMain } from "./diff.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SIM = "packages/sim";

export const setup = (project) => {
	project.provide("baseVersions", readBaseVersions(ROOT, process.env.SINCE || "origin/main"));
};

/**
 * The content hash of each rules version at the merge base of `root`'s HEAD with `since`, version 1
 * first, or an `error` that says why they can't be read.
 */
export const readBaseVersions = (root, since) => {
	if (!existsSync(join(root, ".git"))) return { hashes: [] };

	const dir = mkdtempSync(join(tmpdir(), "base-versions-"));
	const run = (command, ...args) =>
		execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	try {
		const base = run("git", "merge-base", since, "HEAD").trim();
		const tar = join(dir, "sim.tar");
		const noTests = `:(exclude,glob)${SIM}/src/**/tests/**`;
		run("git", "archive", `--output=${tar}`, base, `${SIM}/package.json`, `${SIM}/src`, noTests);
		run("tar", "-xf", tar, "-C", dir);
		const script = fileURLToPath(import.meta.url);
		return { hashes: JSON.parse(run(process.execPath, script, join(dir, SIM, "src"))) };
	} catch (error) {
		const reason = String(error.stderr || error.message).trim();
		return { error: `can't read the rules versions at the merge base with ${since}: ${reason}` };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
};

// The child process: prints the content hashes of the sim whose src/ folder is the argument.
if (isMain(import.meta.url)) {
	await import("./ts-imports.mjs");
	const src = process.argv[2];
	const { listVersions, registry } = await import(join(src, "versions/index.ts"));
	const { stateHash } = await import(join(src, "index.ts"));
	console.log(JSON.stringify(listVersions(registry).map(({ content }) => stateHash(content))));
}
