import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { runBlock } from "./workflow-step.mjs";

// review.yml's gather step on a stacked part (#473): which commit of the base it judges, and what
// it does when the PR was retargeted after the event. The step's own shell runs with a fake gh;
// review-gate.sh runs for real.
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const GATHER = runBlock(
	readFileSync(join(ROOT, ".github/workflows/review.yml"), "utf8"),
	"Gather the PR (read-only token)",
);
const STALE = "c".repeat(40); // GET pulls/<n> .base.sha, behind the base branch
const TIP = "d".repeat(40); // the base branch's tip, as git/ref answers
// GET stacks: #7 as part 2 of stack #9 (#1167: the stack never comes from GET pulls/<n>).
const STACKS = [
	{ number: 9, open: true, base: { ref: "main" }, pull_requests: [{ number: 6 }, { number: 7 }] },
];

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

// `ref` is git/ref's answer (null: a 404), `baseFiles` the compare's file list. The gate runs on
// an unreviewed head, so a run that passes it goes on to the diff, the threads and the issues.
function gather({ base, eventBase = base, ref, baseFiles = ["src/a.ts"] }) {
	dir = mkdtempSync(join(tmpdir(), "review-base-"));
	const bin = join(dir, "bin");
	const temp = join(dir, "temp");
	mkdirSync(bin);
	mkdirSync(temp);
	const pr = {
		number: 7,
		title: "t",
		body: "Part of #1",
		user: { login: "a" },
		base: { ref: base, sha: STALE },
		head: { sha: "a".repeat(40) },
		labels: [],
		additions: 1,
		deletions: 0,
	};
	writeFileSync(join(dir, "pr.json"), JSON.stringify(pr));
	writeFileSync(join(dir, "stacks.json"), JSON.stringify(base === "main" ? [] : STACKS));
	writeFileSync(join(dir, "ref.json"), JSON.stringify(ref ?? {}));
	writeFileSync(
		join(dir, "compare.json"),
		JSON.stringify({ files: baseFiles.map((filename) => ({ filename })) }),
	);
	// The fake applies --jq with jq, as gh does.
	writeFileSync(
		join(bin, "gh"),
		`#!/usr/bin/env bash
echo "gh $*" >>"${dir}/calls"
args=("$@") filter=.
for i in "\${!args[@]}"; do [[ \${args[i]} != --jq ]] || filter=\${args[i+1]}; done
case "$*" in
  *"/git/ref/heads/"*) ${ref === null ? 'echo "gh: Not Found (HTTP 404)" >&2; exit 1' : `f="${dir}/ref.json"`} ;;
  *"/compare/"*) f="${dir}/compare.json" ;;
  *"/stacks?per_page=100&page=1") f="${dir}/stacks.json" ;;
  *"pulls/7/reviews"*) echo '[]' >"${dir}/empty.json"; f="${dir}/empty.json" ;;
  *"pulls/7/files"*) echo '[]' >"${dir}/empty.json"; f="${dir}/empty.json" ;;
  *vnd.github.diff*) printf 'diff\\n'; exit 0 ;;
  *graphql*) echo '[]'; exit 0 ;;
  *"issues/"*) echo '{}'; exit 0 ;;
  *"pulls/7"*) f="${dir}/pr.json" ;;
  *) echo "fake gh: unexpected call: gh $*" >&2; exit 9 ;;
esac
if [[ $filter == . ]]; then cat "$f"; else jq -r "$filter" "$f"; fi
`,
	);
	chmodSync(join(bin, "gh"), 0o755);
	for (const f of ["out", "env", "calls"]) writeFileSync(join(dir, f), "");
	const res = spawnSync("bash", ["-c", GATHER], {
		cwd: ROOT,
		encoding: "utf8",
		env: {
			PATH: `${bin}:${process.env.PATH}`,
			GH_TOKEN: "dummy",
			PR: "7",
			GITHUB_REPOSITORY: "o/r",
			GITHUB_REF: "refs/heads/main",
			DEFAULT_BRANCH: "main",
			EVENT_BASE: eventBase,
			ACTION: "synchronize",
			BOT: "sunny-reviewer",
			ADMIN: "sssoto17",
			THREADS_QUERY: "query",
			RUNNER_TEMP: temp,
			GITHUB_OUTPUT: join(dir, "out"),
			GITHUB_ENV: join(dir, "env"),
		},
	});
	const output = readFileSync(join(dir, "out"), "utf8");
	return {
		code: res.status,
		log: res.stdout + res.stderr,
		out: (key) => output.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1],
		calls: readFileSync(join(dir, "calls"), "utf8").trim().split("\n").filter(Boolean),
	};
}

const tipOf = (branch, sha = TIP, type = "commit") => ({
	ref: `refs/heads/${branch}`,
	object: { type, sha },
});

describe("review.yml's gather on a stacked part (#473)", () => {
	it("judges the base branch's live tip from git/ref, not the PR's .base.sha", () => {
		const g = gather({ base: "lane/part1", ref: tipOf("lane/part1") });
		expect(g.code, g.log).toBe(0);
		expect(g.out("base")).toBe("lane/part1");
		expect(g.out("base_sha")).toBe(TIP);
		expect(g.calls).toContain("gh api repos/o/r/git/ref/heads/lane%2Fpart1");
		expect(g.calls.some((c) => c.includes(`/compare/main...${TIP} `))).toBe(true);
		expect(g.calls.join("\n")).not.toContain(STALE);
		expect(g.out("run")).toBe("true");
	});

	it("still skips when the stack below at the live tip changes restored config", () => {
		const g = gather({ base: "lane-part1", ref: tipOf("lane-part1"), baseFiles: ["CLAUDE.md"] });
		expect(g.code, g.log).toBe(0);
		expect(g.out("base_sha")).toBe(TIP);
		expect(g.out("run")).toBe("false");
		expect(g.log).toContain("GATE skip: restored config");
	});

	it.each([
		["names another branch", tipOf("lane-part1-old")],
		["points at a tag object, not a commit", tipOf("lane-part1", TIP, "tag")],
		["holds no commit SHA", tipOf("lane-part1", "nope")],
		["is a 404 (the branch is gone)", null],
	])("fails, judging nothing, when git/ref's answer %s", (_n, ref) => {
		const g = gather({ base: "lane-part1", ref });
		expect(g.code).not.toBe(0);
		expect(g.out("run")).toBeUndefined();
		expect(g.out("base_sha")).toBeUndefined();
		expect(g.calls.some((c) => c.includes("/compare/"))).toBe(false);
	});

	it("reads no git/ref and no compare for a PR on the default branch", () => {
		const g = gather({ base: "main" });
		expect(g.code, g.log).toBe(0);
		expect(g.out("base_sha")).toBe(STALE);
		expect(g.calls.some((c) => /git\/ref|compare/.test(c))).toBe(false);
		expect(g.out("run")).toBe("true");
	});

	// #987: the release PR (main into release) is never a stacked part and never reviewed here.
	it("skips a PR into release before the diff, the threads and Claude", () => {
		const g = gather({ base: "release", ref: tipOf("release") });
		expect(g.code, g.log).toBe(0);
		expect(g.out("run")).toBe("false");
		expect(g.log).toContain("GATE skip: release");
		expect(g.calls.some((c) => /vnd\.github\.diff|graphql|pulls\/7\/files/.test(c))).toBe(false);
	});

	// The part below merged and GitHub moved the PR to main after the event: the action would
	// restore config from the event's base, the old part's branch.
	it.each([
		["to main", "main", "lane-part1"],
		["onto another part", "lane-part2", "lane-part1"],
		["off main onto a part", "lane-part1", "main"],
	])("skips a PR retargeted %s since the event, reading neither base", (_n, base, eventBase) => {
		const g = gather({ base, eventBase, ref: tipOf(base) });
		expect(g.code, g.log).toBe(0);
		expect(g.out("run")).toBe("false");
		expect(g.log).toContain(
			`GATE skip: retargeted: the event's base was ${eventBase}, the live base is ${base}`,
		);
		expect(g.calls.some((c) => /git\/ref|compare|vnd\.github\.diff|graphql/.test(c))).toBe(false);
	});
});
