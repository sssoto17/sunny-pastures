import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { CannotRun } from "../diff.mjs";
import { closeIssues, decide, judgeStack, mergeStack, ONCE_PER_STACK } from "../stack-merge.mjs";
import { evaluate, yamlValue } from "./gh-expr.mjs";
import { stripComments } from "./workflow-step.mjs";

// The stack merge (#1381; ADR-0002, area 2, "Stacks"): which stacks may merge, how one is merged and
// the issues it closes, against answers shaped like GitHub's REST.
const REPO = "o/r";
const REQUIRED = [
	"ci / lint",
	"ci / test",
	"ci / typecheck",
	"guard / floor",
	"guard / code-owned",
];
const sha = (n) => String(n).padStart(40, "a");
const run = (name, conclusion = "success", status = "completed") => ({ name, status, conclusion });
const review = (state, n, login = "sunny-reviewer[bot]") => ({
	state,
	commit_id: sha(n),
	user: { login },
});

// Part `n` of a stack, ready to merge; `over` replaces any field, `pull` merges into the PR's.
const part = (n, { pull, ...over } = {}) => ({
	number: n,
	state: "open",
	merged_at: null,
	head: { sha: sha(n) },
	pull: {
		state: "open",
		draft: false,
		labels: [],
		mergeable: true,
		head: { sha: sha(n) },
		...pull,
	},
	reviews: [review("APPROVED", n)],
	runs: REQUIRED.map((name) => run(name)),
	statuses: [{ context: "guard / code-owned", state: "success" }],
	inTop: true,
	...over,
});
const lowerRuns = REQUIRED.map((c) => run(c, ONCE_PER_STACK.includes(c) ? "skipped" : "success"));
const judge = (...parts) => judgeStack({ parts, required: REQUIRED });
const withRun = (...extra) => [...REQUIRED.map((name) => run(name)), ...extra];
const merged = (n) => ({ number: n, state: "closed", merged_at: "2026-12-21T20:00:00Z" });

describe("judgeStack", () => {
	it("is ready when every open part may merge, lint, test and typecheck run on the top part", () => {
		expect(judge(part(1, { runs: lowerRuns }), part(2))).toEqual({
			ready: true,
			why: "ready parts: 2",
		});
	});

	it("is ready with its lower parts merged already, and with the admin's approval", () => {
		const approved = part(3, { reviews: [review("APPROVED", 3, "sssoto17")] });
		expect(judge(merged(1), part(2, { runs: lowerRuns }), approved).ready).toBe(true);
	});

	it.each([
		["a draft", { pull: { draft: true } }, "is a draft"],
		["a held part", { pull: { labels: [{ name: "review:admin" }] } }, "waits for the admin"],
		["a conflict", { pull: { mergeable: false } }, "is in conflict"],
		["a newer head", { pull: { head: { sha: sha(9) } } }, "has a newer head"],
		["a part closed meanwhile", { pull: { state: "closed" } }, "is no longer open"],
		["no review", { reviews: [] }, "isn't approved"],
		["an approval on an older head", { reviews: [review("APPROVED", 9)] }, "isn't approved"],
		[
			"a dismissed approval",
			{ reviews: [review("APPROVED", 1), review("DISMISSED", 1)] },
			"isn't approved",
		],
		["a stranger's approval", { reviews: [review("APPROVED", 1, "someone")] }, "isn't approved"],
		[
			"the admin's request for changes beside the reviewer's approval",
			{ reviews: [review("CHANGES_REQUESTED", 1, "sssoto17"), review("APPROVED", 1)] },
			"has changes requested",
		],
		["a head outside the top part", { inTop: false }, "the top part doesn't contain"],
		[
			"a failed twin of a passing check",
			{ runs: withRun(run("guard / floor", "failure")) },
			"failed a required check: guard / floor",
		],
		[
			"a cancelled twin",
			{ runs: withRun(run("guard / floor", "cancelled")) },
			"failed a required check",
		],
		[
			"a running check",
			{ runs: withRun(run("guard / floor", null, "in_progress")) },
			"waits for a required check",
		],
		[
			"a failed status",
			{ statuses: [{ context: "guard / code-owned", state: "failure" }] },
			"failed a required check: guard / code-owned",
		],
		[
			"a check that never ran",
			{ runs: lowerRuns.slice(0, 3) },
			"has no passing run of a required check: guard / floor",
		],
		[
			"a check only ever skipped",
			{ runs: lowerRuns.map((r) => run(r.name, "skipped")) },
			"has no passing run of a required check: guard / floor",
		],
	])("leaves a stack alone for %s", (_n, over, why) => {
		const r = judge(part(1, { runs: lowerRuns, ...over }), part(2));
		expect(r.ready).toBe(false);
		expect(r.why).toContain(
			`#1 ${why.replace(/^the top part doesn't.*/, "has a head the top part doesn't contain")}`,
		);
	});

	it("needs the once-per-stack checks to pass on the top part itself", () => {
		const why = "#2 has no passing run of a required check: ci / lint";
		expect(judge(part(1, { runs: lowerRuns }), part(2, { runs: lowerRuns }))).toEqual({
			ready: false,
			why,
		});
	});

	it("ignores a failing check main doesn't require", () => {
		expect(judge(part(1, { runs: withRun(run("ci / ui", "failure")) })).ready).toBe(true);
	});

	it("leaves a stack alone with a part closed unmerged, wherever it is", () => {
		const closed = { number: 7, state: "closed", merged_at: null };
		expect(judge(closed, part(8)).why).toBe("#7 is closed out of order");
		expect(judge(part(6), closed, part(8)).why).toBe("#7 is closed out of order");
	});

	it("never reads an empty list of required checks, or no open part, as ready", () => {
		expect(judgeStack({ parts: [part(1)], required: [] }).ready).toBe(false);
		expect(judge(merged(1)).ready).toBe(false);
	});
});

describe("decide", () => {
	const stack = (number, over = {}) => ({
		number,
		open: true,
		base: { ref: "main" },
		pull_requests: [1, 2].map((n) => ({
			number: n,
			state: "open",
			merged_at: null,
			head: { sha: sha(n) },
		})),
		...over,
	});
	// REST for parts 1 and 2; `compared` is the compare endpoint's status, `broken` a path that fails.
	const rest = (stacks, { compared = "ahead", broken } = {}) => {
		const answer = (path) => {
			if (path === broken) throw new CannotRun(`GET ${path} answered 502`);
			const n = path.startsWith("pulls/")
				? Number(path.split("/")[1])
				: path.includes(sha(1))
					? 1
					: 2;
			const p = part(n, n === 1 ? { runs: lowerRuns } : {});
			if (path.startsWith("rules/"))
				return [
					{ type: "deletion" },
					{
						type: "required_status_checks",
						parameters: { required_status_checks: REQUIRED.map((context) => ({ context })) },
					},
				];
			if (path === "stacks") return stacks;
			if (path.startsWith("compare/")) return { status: compared };
			if (path.endsWith("/reviews")) return p.reviews;
			if (path.endsWith("/check-runs")) return p.runs;
			return path.endsWith("/status") ? p.statuses : p.pull;
		};
		return { get: async (path) => answer(path), all: async (path) => answer(path) };
	};

	it("names a ready stack's top open part, its head and its open parts", async () => {
		expect(await decide(rest([stack(5)]))).toEqual([
			{ stack: 5, ready: true, why: "ready parts: 2", pr: 2, sha: sha(2), parts: [1, 2] },
		]);
	});

	it("reads only open stacks on main", async () => {
		const others = [stack(6, { open: false }), stack(7, { base: { ref: "release" } })];
		expect(await decide(rest(others))).toEqual([]);
	});

	it.each(["diverged", "behind"])(
		"holds a stack whose top part is %s from a lower one",
		async (compared) => {
			const [r] = await decide(rest([stack(5)], { compared }));
			expect(r).toMatchObject({
				ready: false,
				why: expect.stringContaining("#1 has a head the top part"),
			});
		},
	);

	it("holds a stack it can't read, and still judges the others", async () => {
		const alone = stack(8, { pull_requests: stack(8).pull_requests.slice(1) });
		const judged = await decide(rest([stack(5), alone], { broken: "pulls/1" }));
		expect(judged.map((s) => [s.stack, s.ready])).toEqual([
			[5, false],
			[8, true],
		]);
		expect(judged[0].why).toContain("can't be read");
	});
});

describe("mergeStack", () => {
	const pending = (over = {}) => ({
		status: "pending",
		details: {
			message: "Merge request enqueued.",
			uuid: "u-1",
			expected_head_sha: sha(2),
			...over,
		},
	});
	const done = (status, message) => ({ status: 200, body: { status, details: { message } } });
	const merge = async (...answers) => {
		const calls = [];
		const send = async (...call) => {
			calls.push(call);
			return answers[Math.min(calls.length - 1, answers.length - 1)];
		};
		const result = await mergeStack(
			{ pr: 2, sha: sha(2) },
			{ send, sleep: () => Promise.resolve() },
		);
		return { ...result, calls };
	};

	it("asks for a squash of the top part at the head it judged, never a bypass, and waits", async () => {
		const accepted = { status: 202, body: pending() };
		const r = await merge(
			accepted,
			{ status: 200, body: pending() },
			done("merged", "Pull request was merged."),
		);
		expect(r.merged).toBe(true);
		expect(r.calls).toEqual([
			[
				"PUT",
				"pulls/2/merge-async",
				{ sha: sha(2), merge_method: "squash", merge_action: "direct_merge" },
			],
			["GET", "pulls/2/merge-async/u-1"],
			["GET", "pulls/2/merge-async/u-1"],
		]);
	});

	it("reports GitHub's reason when the merge fails", async () => {
		const r = await merge({ status: 202, body: pending() }, done("failed", "Merge conflict:\nno"));
		expect(r).toMatchObject({ merged: false, message: "Merge conflict: no" });
	});

	it("waits for a pending merge of the same head, and past a server error", async () => {
		const r = await merge({ status: 409, body: pending() }, { status: 502 }, done("merged", "ok"));
		expect(r.merged).toBe(true);
	});

	it.each([
		["another head", { expected_head_sha: sha(9) }],
		["a bypass of the rules", { bypass_rules: true }],
	])("leaves alone a pending merge with %s", async (_n, over) => {
		const r = await merge({ status: 409, body: pending(over) });
		expect(r.merged).toBe(false);
		expect(r.calls).toHaveLength(1);
	});

	it.each([
		["refused", [{ status: 403, body: { message: "Resource not accessible" } }]],
		[
			"unreadable",
			[
				{ status: 202, body: pending() },
				{ status: 404, body: null },
			],
		],
		[
			"still pending after five minutes",
			[
				{ status: 202, body: pending() },
				{ status: 200, body: pending() },
			],
		],
	])("never reads a merge that is %s as merged", async (_n, answers) => {
		expect((await merge(...answers)).merged).toBe(false);
	});
});

describe("closeIssues", () => {
	const close = async (pulls, issues) => {
		const writes = [];
		const get = async (path) => {
			const [kind, n] = path.split("/");
			return (kind === "pulls" ? pulls : issues)[n];
		};
		const write = async (...call) => writes.push(call);
		const closed = await closeIssues(Object.keys(pulls).map(Number), { get, write, repo: REPO });
		return { closed, writes };
	};

	it("closes the issue the closing part names, with a comment, and not a `Part of` one", async () => {
		const pulls = {
			1: { merged: true, body: "Part of #10\n" },
			2: { merged: true, body: "Closes #11\n\nAlso closes o/r#12" },
		};
		const issues = { 10: { state: "open" }, 11: { state: "open" }, 12: { state: "closed" } };
		const { closed, writes } = await close(pulls, issues);
		expect(closed).toEqual([11]);
		expect(writes.map((w) => w.slice(0, 2))).toEqual([
			["PATCH", "issues/11"],
			["POST", "issues/11/comments"],
		]);
		expect(writes[0][2]).toEqual({ state: "closed", state_reason: "completed" });
	});

	it("closes nothing for a part that didn't merge, or a number that is a PR", async () => {
		const pulls = {
			1: { merged: false, body: "Closes #11" },
			2: { merged: true, body: "Fixes #13" },
		};
		const issues = { 11: { state: "open" }, 13: { state: "open", pull_request: {} } };
		expect(await close(pulls, issues)).toEqual({ closed: [], writes: [] });
	});
});

describe("stack-merge.yml", () => {
	const read = (name) =>
		stripComments(readFileSync(new URL(`../../workflows/${name}.yml`, import.meta.url), "utf8"));
	const yml = read("stack-merge");
	const job = (name) => yml.split(/\n(?= {2}[a-z]+:\n)/).find((j) => j.startsWith(`  ${name}:`));
	const runs = (name, github, needs, inputs = {}) =>
		evaluate(yamlValue(job(name), "if", { indent: 4 }), { github, needs, inputs });

	it("wakes on every workflow it names by that workflow's name", () => {
		const names = yml.match(/workflows: \[(.*)\]/)[1].split(", ");
		expect(names.map((n) => read(n).match(/^name: (.*)$/m)[1])).toEqual(names);
	});

	it("gives the deciding job no write, no secret and no environment", () => {
		expect(job("decide")).not.toMatch(/write|secrets\.|environment:/);
	});

	it.each([
		["a ready stack", "workflow_run", '[{"pr":2}]', {}, true],
		["no ready stack", "workflow_run", "[]", {}, false],
		["a run by hand that only logs", "workflow_dispatch", '[{"pr":2}]', { merge: false }, false],
		["a run by hand that merges", "workflow_dispatch", '[{"pr":2}]', { merge: true }, true],
	])("merges or not, for %s", (_n, event_name, ready, inputs, want) => {
		expect(runs("merge", { event_name }, { decide: { outputs: { ready } } }, inputs)).toBe(want);
	});
});
