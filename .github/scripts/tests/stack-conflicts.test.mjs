import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { commentFor, findConflicts, postComments } from "../stack-conflicts.mjs";
import { makeRepo } from "./test-repo.mjs";

const SCRIPT = fileURLToPath(new URL("../stack-conflicts.mjs", import.meta.url));

let repo;
let dir;
const git = (...args) => repo.git(...args).trim();
// Commits `files` on top of `from`, by content; answers the commit's SHA.
const commit = (from, files) => {
	git("switch", "-q", "--detach", from);
	repo.write(files);
	repo.commit();
	return git("rev-parse", "HEAD");
};
const stackOf = (...shas) => ({
	stack: 9,
	parts: shas.map((sha, i) => ({ number: 401 + i, sha })),
});
const find = (stacks, options) => findConflicts(`file://${dir}`, stacks, options);

beforeEach(() => {
	repo = makeRepo({ "a.txt": "a\n", "b.txt": "b\n", "c.txt": "c\n" });
	dir = repo.dir;
	git("config", "uploadpack.allowAnySHA1InWant", "true"); // as GitHub serves a head by its SHA
	git("config", "uploadpack.allowFilter", "true");
});
afterEach(() => repo.cleanup());

describe("findConflicts", () => {
	let base;
	let one;
	let two;
	beforeEach(() => {
		base = git("rev-parse", "main");
		one = commit(base, { "a.txt": "one\n" });
		two = commit(one, { "b.txt": "two\n", "c.txt": "two\n" });
	});
	const mainTakes = (files) => git("branch", "-f", "main", commit(base, files));

	it("finds nothing while main moved elsewhere, or not at all", () => {
		expect(find([stackOf(one, two)])).toEqual([]);
		mainTakes({ "d.txt": "d\n" });
		expect(find([stackOf(one, two)])).toEqual([]);
	});

	it("names the lowest part that conflicts, its head and its files", () => {
		mainTakes({ "a.txt": "main\n", "b.txt": "main\n" });
		expect(find([stackOf(one, two)])).toEqual([
			{ stack: 9, parts: [401, 402], pr: 401, head: one, files: ["a.txt"] },
		]);
	});

	// GitHub's mergeable is true on both parts here: part 1 merges, and part 2 is on part 1.
	it("finds a conflict that only a part above the lowest one has", () => {
		mainTakes({ "b.txt": "main\n", "c.txt": "main\n" });
		expect(find([stackOf(one, two)])).toEqual([
			{ stack: 9, parts: [401, 402], pr: 402, head: two, files: ["b.txt", "c.txt"] },
		]);
	});

	it("reads a part above against the change below it, not against main alone", () => {
		// Part 2 edits the line part 1 wrote, which main never had.
		const onOne = commit(one, { "a.txt": "one, then two\n" });
		mainTakes({ "d.txt": "d\n" });
		expect(find([stackOf(one, onOne)])).toEqual([]);
	});

	it("leaves out a stack it can't read, says so, and still reads the others", () => {
		mainTakes({ "a.txt": "main\n" });
		const said = [];
		const gone = { ...stackOf("d".repeat(40)), stack: 8 };
		const found = find([gone, stackOf(one, two)], { warn: (m) => said.push(m) });
		expect(found.map((c) => c.stack)).toEqual([9]);
		expect(said).toEqual([
			expect.stringMatching(/^::warning .*stack #8 can't be read: git fetch failed/),
		]);
	});

	it("can't run without main", () => {
		expect(() => findConflicts(`file://${dir}/none`, [stackOf(one)])).toThrow("git fetch failed");
	});
});

const HEAD = "a".repeat(40);
const entry = (over) => ({
	stack: 9,
	parts: [401, 402],
	pr: 402,
	head: HEAD,
	files: ["DESIGN.md"],
	...over,
});

describe("commentFor", () => {
	it("names the part, the files and the commands", () => {
		const text = commentFor(entry());
		expect(text).toContain("this part, #402, in:\n\n- `DESIGN.md`\n");
		expect(text).toContain("The stack: #401, #402, bottom to top.");
		expect(text).toContain("scripts/stack.sh refresh 402");
	});

	it("keeps a file name inside its code span, and lists at most 20", () => {
		const files = ["a`\n@someone`", ...Array.from({ length: 24 }, (_, i) => `f${i}`)];
		const text = commentFor(entry({ files }));
		expect(text).toContain("- `a??@someone?`\n");
		expect(text).toContain("- and 5 more");
		expect(text).not.toContain("`f19`");
	});
});

describe("postComments", () => {
	const run = (entries, comments = []) => {
		const sent = [];
		const result = postComments(entries, {
			list: () => comments,
			post: (pr, body) => sent.push({ pr, body }),
		});
		return { ...result, sent };
	};
	const posted = { login: "sunny-factory[bot]", body: commentFor(entry()) };

	it("posts once for the same part, head and files, and again when one changes", () => {
		expect(run([entry()]).posted).toEqual([402]);
		expect(run([entry()], [posted]).sent).toEqual([]);
		expect(run([entry({ files: ["a.md"] })], [posted]).posted).toEqual([402]);
		expect(run([entry({ head: "b".repeat(40) })], [posted]).posted).toEqual([402]);
	});

	it("isn't silenced by the same text from another account", () => {
		expect(run([entry()], [{ ...posted, login: "someone" }]).posted).toEqual([402]);
	});

	it("reports a comment that failed and posts the rest", () => {
		const sent = [];
		const result = postComments([entry({ pr: 401 }), entry()], {
			list: (pr) => {
				if (pr === 401) throw new Error("HTTP 502");
				return [];
			},
			post: (pr) => sent.push(pr),
		});
		expect(result).toEqual({ posted: [402], failed: [401] });
		expect(sent).toEqual([402]);
	});
});

describe("stack-conflicts.mjs comment", () => {
	it("reads the PR's comments and posts through gh, printing no file name", () => {
		mkdirSync(join(dir, "bin"));
		const gh = join(dir, "bin", "gh");
		writeFileSync(
			gh,
			`#!/usr/bin/env bash\necho "$*" >>"${dir}/calls"\nif [[ $* == *POST* ]]; then cat >"${dir}/sent"; fi\n`,
		);
		chmodSync(gh, 0o755);
		const comment = (comments) =>
			spawnSync("node", [SCRIPT, "comment"], {
				encoding: "utf8",
				env: {
					PATH: `${join(dir, "bin")}:${process.env.PATH}`,
					GITHUB_REPOSITORY: "o/r",
					COMMENTS: comments,
				},
			});
		const r = comment(JSON.stringify([entry()]));
		expect([r.status, r.stdout]).toEqual([0, "STACK conflicts: commented on #402\n"]);
		expect(readFileSync(join(dir, "calls"), "utf8")).toContain(
			"api -X POST repos/o/r/issues/402/comments",
		);
		expect(JSON.parse(readFileSync(join(dir, "sent"), "utf8")).body).toBe(commentFor(entry()));

		expect(comment('[{"pr":"402; x"}]').status).toBe(2);
	});
});
