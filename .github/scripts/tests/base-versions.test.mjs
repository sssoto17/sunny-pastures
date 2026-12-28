// The base the rules-version check compares with (#1448): read from git, whatever the working tree
// holds, and an error, never an empty list, when git can't give it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { readBaseVersions } from "../base-versions.mjs";
import { makeRepo } from "./test-repo.mjs";

// A sim small enough to read: the hash is the content itself, and the registry a plain list.
const simWith = (...contents) => ({
	"packages/sim/package.json": '{ "type": "module" }',
	"packages/sim/src/index.ts": "export const stateHash = (content: string): string => content;",
	"packages/sim/src/versions/list.ts": `export const list: string[] = ${JSON.stringify(contents)};`,
	"packages/sim/src/versions/index.ts": [
		'import { list } from "./list.js";',
		"export const registry = list;",
		"export const listVersions = (all: string[]) => all.map((content) => ({ content }));",
	].join("\n"),
});

const cleanups = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));
const makeSim = (...contents) => {
	const repo = makeRepo(simWith(...contents));
	cleanups.push(repo.cleanup);
	return repo;
};

describe("readBaseVersions", () => {
	it("reads the versions at the merge base, not the branch's or the working tree's", () => {
		const repo = makeSim("one", "two");
		repo.write(simWith("one", "edited"));
		repo.commit();
		repo.write(simWith("one", "edited", "three"));

		expect(readBaseVersions(repo.dir, "main")).toEqual({ hashes: ["one", "two"] });
	});

	it("leaves out a version that main got after the branch left it", () => {
		const repo = makeSim("one");
		repo.git("switch", "-q", "main");
		repo.write(simWith("one", "two"));
		repo.commit();
		repo.git("switch", "-q", "work");

		expect(readBaseVersions(repo.dir, "main")).toEqual({ hashes: ["one"] });
	});

	it("gives an error when the base is missing or its sim can't be read", () => {
		const repo = makeSim("one");
		const empty = makeRepo({ "README.md": "no sim" });
		cleanups.push(empty.cleanup);

		expect(readBaseVersions(repo.dir, "origin/main")).toEqual({
			error: expect.stringContaining("the merge base with origin/main"),
		});
		expect(readBaseVersions(empty.dir, "main")).toEqual({
			error: expect.stringContaining("packages/sim"),
		});
	});

	it("has nothing to compare in a copy without git, such as the hand-in's zip", () => {
		const dir = mkdtempSync(join(tmpdir(), "base-versions-test-"));
		cleanups.push(() => rmSync(dir, { recursive: true, force: true }));

		expect(readBaseVersions(dir, "origin/main")).toEqual({ hashes: [] });
	});
});
