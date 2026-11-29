import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { evaluate, yamlValue } from "./gh-expr.mjs";
import { GH_ESCAPE_REFUSAL, runBlock, stripComments } from "./workflow-step.mjs";

// The auto-merge backstop (#746; ADR-0002, area 2, "Auto-merge"): its `if:` run on event fixtures
// shaped like GitHub's `pull_request: closed` payload, and its run block run with a fake gh.
const yml = stripComments(
	readFileSync(new URL("../../workflows/merge-closes.yml", import.meta.url), "utf8"),
);
const STEP = "Close the issues GitHub left open";
const jobIf = yamlValue(yml, "if", { indent: 4 });

// A `pull_request: closed` event as GitHub sends it, trimmed.
const closed = ({ merged = true, base = "main", head = "o/r" } = {}) => ({
	repository: "o/r",
	event_name: "pull_request",
	event: {
		action: "closed",
		repository: { default_branch: "main" },
		pull_request: {
			number: 741,
			merged,
			base: { ref: base },
			head: { repo: { full_name: head } },
			body: "Part of #12\n\nCloses #740",
		},
	},
});

describe("merge-closes.yml's trigger and permissions", () => {
	it("runs on a closed pull_request into main, never pull_request_target", () => {
		expect(yml).toMatch(
			/^on:\n {2}pull_request:\n {4}types: \[closed\]\n {4}branches: \[main\]\n/m,
		);
		expect(yml).not.toContain("pull_request_target");
	});

	it("holds issues write and pull-requests read, and nothing more", () => {
		expect(yml).toMatch(/^permissions: \{\}$/m);
		const perms = yml.match(/^ {4}permissions:\n((?: {6}\S.*\n)+)/m)[1];
		expect(
			perms
				.trim()
				.split("\n")
				.map((l) => l.replace(/ #.*/, "").trim()),
		).toEqual(["issues: write", "pull-requests: read"]);
	});

	it("checks out nothing, reads no secret and puts no expression in its shell", () => {
		expect(yml).not.toMatch(/uses:|secrets\.|actions\/checkout/);
		expect(runBlock(yml, STEP)).not.toContain("${{");
	});

	it("never reads the PR's body, title or branch", () => {
		expect(yml).not.toMatch(/pull_request\.(body|title)|head\.ref|head_ref|GITHUB_HEAD_REF/);
	});
});

describe("merge-closes.yml's job condition", () => {
	it("runs for a PR from this repo merged into the default branch", () => {
		expect(evaluate(jobIf, { github: closed() })).toBe(true);
	});

	it.each([
		["a PR closed unmerged", closed({ merged: false })],
		["a stack part merged into another part's branch", closed({ base: "746-part-1" })],
		["a fork's PR", closed({ head: "someone/r" })],
	])("skips %s", (_n, github) => {
		expect(evaluate(jobIf, { github })).toBe(false);
	});
});

// A fake gh: logs each call on one line. The GraphQL read answers from closing.json through the
// script's own --jq filter, run with the real jq, so the filter is tested too. Every write
// answers nothing, as `--silent` does.
const FAKE_GH = `#!/usr/bin/env bash
d=$(dirname "$0")
s="$*"
s=$(tr -s ' \\n' ' ' <<<"$s")
s=\${s% }
printf '%s\\n' "$s" >>"$d/calls"
jqf=""; prev=""
for a in "$@"; do
  [[ $prev == --jq ]] && jqf=$a
  prev=$a
done
case "$*" in
  "api graphql "*) [[ -f $d/fail-read ]] && exit 1 ;;
  "api --silent -X PATCH repos/o/r/issues/"*) [[ -f $d/fail-close ]] && exit 1; exit 0 ;;
  "api --silent -X POST repos/o/r/issues/"*"/comments "*) [[ -f $d/fail-comment ]] && exit 1; exit 0 ;;
  *) echo "fake gh: unexpected call: $*" >&2; exit 98 ;;
esac
out="$d/response"
jq -r "$jqf" "$d/closing.json" >"$out"
${GH_ESCAPE_REFUSAL}`;

// A node of closingIssuesReferences as GraphQL gives it.
const ref = (number, state = "OPEN", repo = "o/r") => ({
	number,
	state,
	repository: { nameWithOwner: repo },
});

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

function backstop(refs, { pr = "741", fail = [] } = {}) {
	dir = mkdtempSync(join(tmpdir(), "merge-closes-"));
	writeFileSync(join(dir, "gh"), FAKE_GH);
	chmodSync(join(dir, "gh"), 0o755);
	writeFileSync(join(dir, "calls"), "");
	writeFileSync(
		join(dir, "closing.json"),
		JSON.stringify({
			data: { repository: { pullRequest: { closingIssuesReferences: { nodes: refs } } } },
		}),
	);
	for (const f of fail) writeFileSync(join(dir, `fail-${f}`), "");
	const r = spawnSync("bash", ["-c", runBlock(yml, STEP)], {
		encoding: "utf8",
		env: {
			PATH: `${dir}:${process.env.PATH}`,
			GH_TOKEN: "x",
			GITHUB_REPOSITORY: "o/r",
			PR: pr,
			SETTLE: "0",
		},
	});
	const calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n").filter(Boolean);
	return { ...r, calls, writes: calls.filter((c) => !c.startsWith("api graphql ")) };
}

describe("merge-closes.yml's backstop step", () => {
	it("reads the PR's closing references from GraphQL, by number", () => {
		const { status, calls } = backstop([]);
		expect(status).toBe(0);
		expect(calls).toHaveLength(1);
		expect(calls[0]).toMatch(/^api graphql -f query=.*closingIssuesReferences/);
		expect(calls[0]).toContain("-F owner=o -F name=r -F pr=741");
	});

	it("closes an open linked issue as completed, then comments the PR's number", () => {
		const { status, writes, stdout } = backstop([ref(740)]);
		expect(status).toBe(0);
		expect(writes).toEqual([
			"api --silent -X PATCH repos/o/r/issues/740 -f state=closed -f state_reason=completed",
			"api --silent -X POST repos/o/r/issues/740/comments -f body=Closed by the merge of #741: GitHub left it open (auto-merge backstop, #746).",
		]);
		expect(stdout).toContain("closed #740");
	});

	it("leaves an issue GitHub already closed alone", () => {
		const { status, writes, stdout } = backstop([ref(740, "CLOSED")]);
		expect(status).toBe(0);
		expect(writes).toEqual([]);
		expect(stdout).toContain("nothing left open");
	});

	// The script reads nothing but the references (the fake refuses any other read, and the static
	// test above finds no body, title or branch), so a `Part of #N` mention, which GitHub resolves
	// to no reference, can only reach it as an empty list.
	it("does nothing when GitHub resolved no closing reference, as for a `Part of #N` mention", () => {
		const { status, calls, writes } = backstop([]);
		expect(status).toBe(0);
		expect(calls.join("\n")).not.toMatch(/pulls\/|body|title/);
		expect(writes).toEqual([]);
	});

	it("waits for GitHub's own close to land before it reads", () => {
		expect(yml).toMatch(/^ {10}SETTLE: [1-9]\d*$/m);
		expect(runBlock(yml, STEP)).toMatch(/sleep "\$SETTLE"\n[\s\S]*gh api graphql/);
	});

	it("never touches an issue in another repository", () => {
		const { status, writes } = backstop([ref(5, "OPEN", "o/other"), ref(740)]);
		expect(status).toBe(0);
		expect(writes.join("\n")).not.toContain("issues/5");
		expect(writes[0]).toContain("issues/740 ");
	});

	it("closes every open one of several, and skips the closed ones", () => {
		const { writes } = backstop([ref(740), ref(741, "CLOSED"), ref(742)]);
		expect(writes.filter((w) => w.includes("PATCH"))).toEqual([
			"api --silent -X PATCH repos/o/r/issues/740 -f state=closed -f state_reason=completed",
			"api --silent -X PATCH repos/o/r/issues/742 -f state=closed -f state_reason=completed",
		]);
	});

	it("refuses a PR number that isn't one, before any call", () => {
		const { status, calls } = backstop([ref(740)], { pr: "1; rm -rf /" });
		expect(status).not.toBe(0);
		expect(calls).toEqual([]);
	});

	it("fails when it can't read the references, closing nothing", () => {
		const { status, writes } = backstop([ref(740)], { fail: ["read"] });
		expect(status).not.toBe(0);
		expect(writes).toEqual([]);
	});

	it("fails, naming it, when the comment after a close fails", () => {
		const { status, writes, stdout } = backstop([ref(740)], { fail: ["comment"] });
		expect(status).not.toBe(0);
		expect(writes[0]).toContain("PATCH");
		expect(stdout).toContain("::error::merge-closes: these failed: #740's comment");
	});

	it("fails, without the comment, when a close fails", () => {
		const { status, writes, stdout } = backstop([ref(740)], { fail: ["close"] });
		expect(status).not.toBe(0);
		expect(writes.join("\n")).not.toContain("comments");
		expect(stdout).toContain("::error::");
	});
});
