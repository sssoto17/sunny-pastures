import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { whyChanged } from "../unchanged-rebase.mjs";

const LINES = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
const edited = (edits, lines = LINES) => `${lines.map((l, i) => edits[i + 1] ?? l).join("\n")}\n`;

let dir;
let base;
let signed;
const git = (...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
// Commits `files` on top of `from`, by content; answers the commit's SHA.
const commit = (from, files) => {
	if (from) git("checkout", "-q", "--detach", from);
	for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
	git("add", "-A");
	git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "x");
	return git("rev-parse", "HEAD");
};
// The signed-off change (line 20 of a.txt) against `now`, the new base and head.
const why = (now, then = { base, head: signed }) => whyChanged(`file://${dir}`, then, now);

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "unchanged-rebase-test-"));
	git("init", "-q");
	git("config", "commit.gpgsign", "false");
	git("config", "uploadpack.allowAnySHA1InWant", "true"); // as GitHub serves a replaced head
	base = commit(null, { "a.txt": edited({}), "b.txt": "b\n" });
	signed = commit(base, { "a.txt": edited({ 20: "mine" }) });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("whyChanged", () => {
	it("is null for the same change on a newer base, in another file or elsewhere in this one", () => {
		const other = commit(base, { "b.txt": "b2\n" });
		expect(why({ base: other, head: commit(other, { "a.txt": edited({ 20: "mine" }) }) })).toBe(
			null,
		);

		const moved = ["new top", ...LINES];
		const same = commit(base, { "a.txt": edited({}, moved) });
		const head = commit(same, { "a.txt": edited({ 21: "mine" }, moved) });
		expect(why({ base: same, head })).toBe(null);
	});

	it("is null for a binary file whose bytes didn't change", () => {
		const bytes = Uint8Array.from([0, 200, 201, 10]);
		const then = { base, head: commit(base, { "x.bin": bytes }) };
		const other = commit(base, { "b.txt": "b2\n" });
		expect(why({ base: other, head: commit(other, { "x.bin": bytes }) }, then)).toBe(null);
		const changed = commit(other, { "x.bin": Uint8Array.from([0, 200, 202, 10]) });
		expect(why({ base: other, head: changed }, then)).toContain("isn't the signed-off change");
	});

	it.each([
		["one changed line", { "a.txt": edited({ 20: "mine!" }) }],
		["one more line", { "a.txt": edited({ 5: "sneaked in", 20: "mine" }) }],
		["one more file", { "a.txt": edited({ 20: "mine" }), "c.txt": "c\n" }],
		["a line put elsewhere", { "a.txt": edited({ 10: "mine" }) }],
	])("says so for %s", (_, files) => {
		const other = commit(base, { "b.txt": "b2\n" });
		expect(why({ base: other, head: commit(other, files) })).toContain(
			"isn't the signed-off change",
		);
	});

	// The added and removed lines alone are the same here: only where they landed differs.
	it("says so for the same lines moved between two identical blocks", () => {
		const block = ["job:", "  a", "  b", "  c", "  d"];
		const text = (at) =>
			`${[...block, ...block].flatMap((l, i) => (i === at ? [l, "  write"] : [l])).join("\n")}\n`;
		const twice = commit(base, { "w.yml": text(-1) });
		const then = { base: twice, head: commit(twice, { "w.yml": text(2) }) };
		const other = commit(twice, { "b.txt": "b2\n" });
		expect(why({ base: other, head: commit(other, { "w.yml": text(7) }) }, then)).toContain(
			"isn't the signed-off change",
		);
	});

	it("says so for a rebase that had to resolve a conflict", () => {
		const other = commit(base, { "a.txt": edited({ 20: "theirs" }) });
		const head = commit(other, { "a.txt": edited({ 20: "mine" }) });
		expect(why({ base: other, head })).toContain("conflicts");
	});

	it("says so when the base already took part of the change", () => {
		const then = { base, head: commit(base, { "a.txt": edited({ 3: "one", 20: "mine" }) }) };
		const other = commit(base, { "a.txt": edited({ 3: "one" }) });
		const head = commit(other, { "a.txt": edited({ 3: "one", 20: "mine" }) });
		expect(why({ base: other, head }, then)).toContain("adds or removes other lines");
	});

	it("says so for a file made executable", () => {
		const other = commit(base, { "b.txt": "b2\n" });
		commit(other, { "a.txt": edited({ 20: "mine" }) });
		git("update-index", "--chmod=+x", "a.txt");
		git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "x");
		expect(why({ base: other, head: git("rev-parse", "HEAD") })).not.toBe(null);
	});

	// Part 2 of a stack, moved onto main once part 1 was squash-merged there.
	it("is null for a stack part moved off a merged lower part", () => {
		const upper = commit(signed, { "c.txt": "part 2\n" });
		const main = commit(base, { "a.txt": edited({ 20: "mine" }), "b.txt": "b2\n" });
		const now = { base: main, head: commit(main, { "c.txt": "part 2\n" }) };
		expect(why(now, { base: signed, head: upper })).toBe(null);
	});

	it("can't run when a commit can't be fetched", () => {
		expect(() => why({ base, head: "d".repeat(40) })).toThrow("git fetch failed");
	});
});
