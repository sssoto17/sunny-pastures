import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../record-rules-version.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SCRIPT_PATH = relative(ROOT, SCRIPT);
const IMPORTS_PATH = ".github/scripts/ts-imports.mjs";
const REGISTRY = "packages/sim/src/versions/index.ts";
const TESTS = "packages/sim/src/versions/tests";

const run = (...args) => runIn(ROOT, ...args);

function runIn(root, ...args) {
	const script = join(root, SCRIPT_PATH);
	const { status, stderr } = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
	return { code: status, err: stderr };
}

/**
 * Runs the script in a throwaway copy of the sim whose last recorded hash is removed, so version 13
 * is unreleased there whether or not the game's registry has an open version after it (#926, #1191).
 * The script refuses before it writes, and the copy is removed after.
 */
function runUnreleased(...args) {
	const root = mkdtempSync(join(tmpdir(), "record-rules-version-"));
	try {
		for (const path of [
			SCRIPT_PATH,
			IMPORTS_PATH,
			"packages/sim/package.json",
			"packages/sim/src",
		]) {
			cpSync(join(ROOT, path), join(root, path), { recursive: true });
		}
		// The recorder's harness imports fast-check, so the copy reads the sim's own install.
		symlinkSync(join(ROOT, "packages/sim/node_modules"), join(root, "packages/sim/node_modules"));
		const registry = readFileSync(join(root, REGISTRY), "utf8");
		const hashes = [...registry.matchAll(/contentHash: "[0-9a-f]{64}"/g)];
		const last = hashes.at(-1);
		if (last === undefined) throw new Error("The registry records no contentHash.");
		const opened =
			registry.slice(0, last.index) +
			"contentHash: null" +
			registry.slice(last.index + last[0].length);
		writeFileSync(join(root, REGISTRY), opened);
		return runIn(root, ...args);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

/**
 * Runs the script in a throwaway copy of the sim without `removed`, a recording file, with the
 * repo's Prettier, and returns what it wrote there in place of the repo's file. The copy is removed
 * after.
 */
function runWithout(removed, ...args) {
	const root = mkdtempSync(join(tmpdir(), "record-rules-version-"));
	try {
		for (const path of [
			SCRIPT_PATH,
			IMPORTS_PATH,
			"packages/sim/package.json",
			"packages/sim/src",
			".prettierrc",
		]) {
			cpSync(join(ROOT, path), join(root, path), { recursive: true });
		}
		symlinkSync(join(ROOT, "packages/sim/node_modules"), join(root, "packages/sim/node_modules"));
		symlinkSync(join(ROOT, "node_modules"), join(root, "node_modules"));
		rmSync(join(root, TESTS, removed));
		const result = runIn(root, ...args);
		const read = (file) => readFileSync(join(root, TESTS, file), "utf8");
		return { ...result, written: read(removed), recordings: read("recordings.ts") };
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

// The script writes into the repo only once a version is released; these cases refuse before any
// write, so they leave the working tree as it was (#154).
describe("record-rules-version", () => {
	it("exits 2 with its usage when the argument isn't a rules version", () => {
		expect(run("one")).toEqual({ code: 2, err: expect.stringContaining("usage:") });
		expect(run()).toEqual({ code: 2, err: expect.stringContaining("usage:") });
	});

	it("refuses a version the registry doesn't hold", () => {
		expect(run("99")).toEqual({ code: 1, err: expect.stringContaining("no rules version 99") });
	});

	it("refuses an unreleased version, naming the hash to record in the registry first", () => {
		const { code, err } = runUnreleased("13");

		expect(code).toBe(1);
		expect(err).toMatch(/version 13 isn't released: its content hashes to [0-9a-f]{64}/);
	});

	it.each(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13"])(
		"refuses to record released version %s again (#856, #926, #1191, #1439, #1502, #1514, #1526, #1527, #1533, #1553, #1566)",
		(version) => {
			expect(run(version)).toEqual({
				code: 1,
				err: expect.stringContaining("is recorded already"),
			});
		},
	);

	it("exits 2 with its usage for a scenario it doesn't have", () => {
		expect(run("2", "random")).toEqual({ code: 2, err: expect.stringContaining("usage:") });
		expect(run("2", "steered", "again")).toEqual({
			code: 2,
			err: expect.stringContaining("usage:"),
		});
	});

	it.each(["2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13"])(
		"refuses to record version %s's steered log again (#948, #1191, #1439, #1502, #1514, #1526, #1527, #1533, #1553, #1566)",
		(version) => {
			expect(run(version, "steered")).toEqual({
				code: 1,
				err: expect.stringContaining(`version ${version}'s steered log is recorded already`),
			});
		},
	);

	it.each(["2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13"])(
		"records version %s's steered log as the repo holds it, listed after its generated one (#948, #1191, #1439, #1502, #1514, #1526, #1527, #1533, #1553, #1566)",
		(version) => {
			const file = `rulesVersion${version}Steered.ts`;
			const { code, written, recordings } = runWithout(file, version, "steered");

			expect(code).toBe(0);
			expect(written).toBe(readFileSync(join(ROOT, TESTS, file), "utf8"));
			expect(recordings).toBe(readFileSync(join(ROOT, TESTS, "recordings.ts"), "utf8"));
		},
	);
});
