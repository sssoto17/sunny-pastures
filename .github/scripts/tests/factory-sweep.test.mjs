import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { decideSweep, markPulls, readWake } from "../factory-sweep.mjs";

const SCRIPT = fileURLToPath(new URL("../factory-sweep.mjs", import.meta.url));
const GATHER = fileURLToPath(new URL("../factory-sweep-gather.sh", import.meta.url));
const REPO = "https://api.github.com/repos/sssoto17/sunny-pastures";
const BOT = "sunny-factory[bot]";
const HEAD = "f6cd23e7243ac2e33c0f65a4024a352086d1a6aa";
const OLD = "0123456789abcdef0123456789abcdef01234567";
const FIXES =
	"merge after fixes: PR #586 at f6cd23e, full\n\nFindings\n1. [Required, confirmed] x\n";

// The sweep's clock in the decideSweep tests: the routine's claims are read against it (D7).
const T0 = Date.parse("2026-11-28T12:00:00Z");
// A board item as the gather step shapes it from the REST Projects API: Priority (#619), Week and
// Size (D9, #710).
const item = (number, { priority = "P2", week = null, size = null, repo = REPO } = {}) => ({
	number,
	repository_url: repo,
	priority,
	week,
	size,
});
// An issue carrying a factory:* label as `GET …/issues?state=all&labels=factory:<state>` returns it,
// trimmed, with the open native blockers the gather reads for an open factory:ready one.
const issue = (
	number,
	{
		author = "OWNER",
		labels = ["factory:ready"],
		pr = false,
		state = "open",
		blockedBy = [],
		workingSince,
	} = {},
) => ({
	number,
	state,
	author_association: author,
	labels: labels.map((name) => ({ name })),
	...(pr ? { pull_request: { url: "x" } } : {}),
	...(blockedBy ? { blocked_by: blockedBy } : {}),
	...(workingSince === undefined ? {} : { working_since: workingSince }),
});
// An open PR, trimmed, with `factory` (every commit the App's bot user's) and `factory_authored`
// (any commit authored by it) as the gather sets them.
const pull = (
	number,
	ref,
	login = "sssoto17",
	{ sha = HEAD, factory = false, authored = factory } = {},
) => ({
	number,
	head: { ref, sha },
	user: { login },
	factory,
	factory_authored: authored,
});
// A factory PR, and a review of it by sunny-reviewer[bot] as the gather trims it (#588).
const factoryPull = (number, sha = HEAD) =>
	pull(number, `${number}-x`, BOT, { sha, factory: true });
// A lane's PR (#336): opened as the App from a `claude/` branch, with commits of its own (#657).
const lanePull = (number) => pull(number, `claude/lane-${number}`, BOT);
// A factory PR a lane or the admin pushed a fix commit to: some commits the bot user's, not all.
const mixedPull = (number) => pull(number, `${number}-x`, BOT, { authored: true });
const review = (
	pr,
	{
		state = "CHANGES_REQUESTED",
		commit = HEAD,
		body = FIXES,
		login = "sunny-reviewer[bot]",
		at = "2026-11-22T22:47:40Z",
	} = {},
) => ({
	pr,
	user: { login },
	state,
	commit_id: commit,
	submitted_at: at,
	body,
});
// A commit as `GET …/pulls/{n}/commits` lists it, trimmed as the gather writes it to
// commits/<n>.json: its author's and committer's emails, and the committer's date.
const commit = (author, committer = author, { message = "x", sha = "c", date = null } = {}) => ({
	sha,
	commit: {
		author: { email: author },
		committer: { email: committer, date },
		message,
	},
});
const BOT_EMAIL = "355564973+sunny-factory[bot]@users.noreply.github.com";
const LANE_EMAIL = "noreply@anthropic.com";
// The commits behind the marks a test gave an App's PR: the bot user's head commit, then a lane's
// when only `factory_authored` is set; a lane's alone when neither is.
const commitsOf = ({ head, factory, factory_authored: authored, head_date: date = null }) => {
	const own = commit(BOT_EMAIL, BOT_EMAIL, { sha: head.sha, date });
	if (factory) return [own];
	return authored ? [own, commit(LANE_EMAIL)] : [commit(LANE_EMAIL)];
};
// A factory PR as the gather leaves it for a PR run (#710): mergeable from `GET …/pulls/{n}`, and
// its head's committer date.
const atHead = (n, { mergeable = true, date = "2026-11-28T10:00:00Z" } = {}) => ({
	...factoryPull(n),
	mergeable,
	head_date: date,
});
// The PR's issue at factory:review, last claimed (factory:working) at `since`.
const claimed = (n, since = "2026-11-28T09:00:00Z") =>
	issue(n, { labels: ["factory:review"], workingSince: since });
// An issue at factory:working, the routine's claim since `since` (D7, D16).
const working = (n, since) => issue(n, { labels: ["factory:working"], workingSince: since });

const decide = (over = {}) =>
	decideSweep({
		enabled: "true",
		maxOpenPrs: "",
		now: T0,
		items: [item(10), item(11)],
		issues: [issue(10), issue(11)],
		pulls: [],
		closed: [],
		refs: [],
		reviews: [],
		done: [],
		...over,
	});

describe("decideSweep", () => {
	it.each(["", "false", "TRUE", "true\n"])(
		"dispatches nothing while FACTORY_ENABLED is %j, before it reads anything",
		(enabled) => {
			const d = decide({ enabled, items: null, pulls: null });
			expect(d.dispatch).toBeNull();
			expect(d.reason).toMatch(/^switch off: FACTORY_ENABLED is /);
		},
	);

	it("dispatches nothing once the factory's open PRs, drafts included, reach the default cap of 4", () => {
		const mine = [1, 2, 3].map((n) => factoryPull(100 + n));
		const theirs = [pull(110, "110-y"), pull(111, "111-z")];
		expect(decide({ pulls: [...mine, ...theirs] })).toMatchObject({
			dispatch: 10,
			open: 3,
			lanes: 0,
			cap: 4,
		});
		const d = decide({ pulls: [...mine, factoryPull(104), ...theirs] });
		expect(d).toMatchObject({ dispatch: null, open: 4, lanes: 0, cap: 4 });
		expect(d.reason).toBe("open-PR cap reached: 4 open factory PRs, cap 4");
	});

	// #657: lanes open their PRs as sunny-factory[bot] too (#336), but commit as themselves.
	it("dispatches past 4 open lane PRs, which it doesn't count against the cap", () => {
		const lanes = [645, 647, 649, 651].map(lanePull);
		const d = decide({ pulls: lanes });
		expect(d).toMatchObject({ dispatch: 10, open: 0, lanes: 4, cap: 4 });
		const full = decide({ pulls: [...lanes, ...[1, 2, 3, 4].map((n) => factoryPull(600 + n))] });
		expect(full).toMatchObject({ dispatch: null, open: 4, lanes: 4, cap: 4 });
		expect(full.reason).toBe("open-PR cap reached: 4 open factory PRs, cap 4");
	});

	// #657: a factory run made it, so it still waits in the review queue as the factory's.
	it("counts a factory PR with a lane's or the admin's fix commit on it against the cap", () => {
		const pulls = [mixedPull(601), factoryPull(602), factoryPull(603), lanePull(645)];
		expect(decide({ pulls })).toMatchObject({ dispatch: 10, open: 3, lanes: 1 });
		const d = decide({ pulls: [...pulls, mixedPull(604)] });
		expect(d).toMatchObject({ dispatch: null, open: 4, lanes: 1 });
		expect(d.reason).toMatch(/^open-PR cap reached: 4 open factory PRs/);
	});

	it("reads FACTORY_MAX_OPEN_PRS, and dispatches nothing on a value that isn't a whole number", () => {
		expect(decide({ maxOpenPrs: "0" })).toMatchObject({ dispatch: null, open: 0, cap: 0 });
		expect(decide({ maxOpenPrs: "3" })).toMatchObject({ dispatch: 10, cap: 3 });
		for (const maxOpenPrs of ["-1", "four", "1.5", " 4"]) {
			const d = decide({ maxOpenPrs });
			expect(d.dispatch).toBeNull();
			expect(d.reason).toMatch(/^FACTORY_MAX_OPEN_PRS .* isn't a whole number/);
		}
	});

	it("orders the eligible issues by Priority, P0 first, then board order", () => {
		const items = [
			item(20, { priority: "P2" }),
			item(21, { priority: null }),
			item(22, { priority: "P1" }),
			item(23, { priority: "P0" }),
			item(24, { priority: "P1" }),
		];
		const d = decide({ items, issues: [20, 21, 22, 23, 24].map((n) => issue(n)) });
		expect(d.eligible.map((e) => e.number)).toEqual([23, 22, 24, 20, 21]);
		expect(d.dispatch).toBe(23);
		expect(d.reason).toBe("dispatch #23 (P0)");
	});

	// D9 (#710): Priority, then Week (earliest first), then Size (S, M, L), each unset last.
	it("orders issues of one Priority by Week, then Size, then board order", () => {
		const items = [
			item(25, { priority: "P1", week: "Wk 7", size: "S" }),
			item(26, { priority: "P1", week: null, size: "S" }),
			item(27, { priority: "P1", week: "Wk 6", size: "L" }),
			item(28, { priority: "P1", week: "Wk 6", size: null }),
			item(29, { priority: "P1", week: "Wk 6", size: "S" }),
			item(30, { priority: "P1", week: "Wk 10", size: "S" }),
			item(31, { priority: "P1", week: "Wk 6", size: "M" }),
			item(32, { priority: "P0", week: null, size: null }),
		];
		const d = decide({ items, issues: items.map((i) => issue(i.number)) });
		expect(d.eligible.map((e) => e.number)).toEqual([32, 29, 31, 27, 28, 25, 30, 26]);
		expect(d.reason).toBe("dispatch #32 (P0)");
		expect(d.eligible[1]).toEqual({ number: 29, priority: "P1", week: "Wk 6", size: "S" });
	});

	// #619: factory:ready is the only gate; Status, Mode and Track aren't read.
	it("takes a factory:ready issue whatever its column, and one not on the board last", () => {
		const items = [
			{ ...item(30, { priority: "P3" }), status: "Backlog", mode: "Manual" },
			{ ...item(31, { priority: "P3" }), status: "In review" },
		];
		const d = decide({ items, issues: [issue(32), issue(31), issue(30)] });
		expect(d.eligible.map((e) => e.number)).toEqual([30, 31, 32]);
		expect(d.dispatch).toBe(30);
	});

	it("skips what the gate would refuse, and says why", () => {
		const issues = [
			issue(41, { labels: ["chore"] }),
			issue(42, { author: "CONTRIBUTOR" }),
			issue(43, { pr: true }),
			issue(44),
			issue(45),
			issue(46, { labels: ["factory:ready", "blocked:admin"] }),
			issue(47),
			issue(48, { blockedBy: [594, 600] }),
			issue(49, { blockedBy: null }),
		];
		const d = decide({
			items: issues.map((i) => item(i.number)),
			issues,
			pulls: [pull(500, "44-thing")],
			refs: [{ ref: "refs/heads/45-thing" }, { ref: "refs/heads/470-other" }],
		});
		expect(d.skipped).toEqual([
			{ number: 42, why: "opened by a CONTRIBUTOR, not the owner or a collaborator" },
			{ number: 44, why: "has PR #500 from a 44- branch" },
			{ number: 45, why: "has the branch 45-thing" },
			{ number: 46, why: "carries blocked:admin" },
			{ number: 48, why: "blocked by #594, #600" },
			{ number: 49, why: "its blockers weren't read" },
		]);
		expect(d.eligible.map((e) => e.number)).toEqual([47]);
		expect(d.dispatch).toBe(47);
	});

	// #619: the claude_ran edited-since rule is gone; factory:failed keeps a failed issue out.
	it("never picks an issue at factory:working, factory:review or factory:failed", () => {
		const issues = [
			working(60, "2026-11-28T11:00:00Z"),
			...["review", "failed"].map((s, i) => issue(61 + i, { labels: [`factory:${s}`] })),
		];
		const pulls = [pull(501, "61-x", BOT)];
		const d = decide({ items: [], issues, pulls });
		expect(d.eligible).toEqual([]);
		const idle = decide({ items: [], issues: [issues[2]] });
		expect(idle).toMatchObject({ dispatch: null, reason: "no eligible issue" });
	});

	it("moves the issue it dispatches to factory:working, and writes that move", () => {
		const d = decide();
		expect(d.dispatch).toBe(10);
		expect(d.moves).toEqual([{ issue: 10, from: ["ready"], to: "working", why: "dispatched" }]);
	});

	describe("the reconcile (#619)", () => {
		it("strips every factory:* label from a closed issue", () => {
			const d = decide({
				issues: [issue(70, { state: "closed", labels: ["factory:review", "area:ci"] })],
			});
			expect(d.moves).toEqual([
				{ issue: 70, from: ["review"], to: null, why: "the issue is closed" },
			]);
		});

		it("keeps the most advanced of several factory:* labels, and says so", () => {
			const d = decide({
				issues: [
					issue(71, { labels: ["factory:failed", "factory:review"] }),
					issue(76, {
						labels: ["factory:working", "factory:ready"],
						workingSince: "2026-11-28T08:00:00Z",
					}),
					issue(77, { labels: ["factory:ready", "factory:failed", "factory:review"] }),
				],
				pulls: [pull(600, "76-x"), pull(601, "77-x")],
			});
			expect(d.dispatch).toBeNull();
			expect(d.moves).toEqual([
				{
					issue: 71,
					from: ["review", "failed"],
					to: "failed",
					why: "several factory:* labels: kept factory:failed",
				},
				{
					issue: 76,
					from: ["ready", "working"],
					to: "review",
					why: "several factory:* labels: kept factory:working; stale: factory:working since 2026-11-28T08:00:00Z, over 3 h; PR #600 is open",
				},
				{
					issue: 77,
					from: ["ready", "review", "failed"],
					to: "failed",
					why: "several factory:* labels: kept factory:failed",
				},
			]);
		});

		// #628 (admin, 23 Nov 2026): adding factory:ready to a failed issue is a retry.
		it("reads factory:ready beside factory:failed as a retry: keeps ready, drops failed, dispatches", () => {
			const d = decide({
				items: [item(71)],
				issues: [issue(71, { labels: ["factory:failed", "factory:ready"] })],
			});
			expect(d.moves).toEqual([
				{
					issue: 71,
					from: ["ready", "failed"],
					to: "working",
					why: "dispatched",
				},
			]);
			expect(d.dispatch).toBe(71);
		});

		it("keeps the retry's factory:ready but skips it while a blocker holds", () => {
			const d = decide({
				items: [item(71), item(72)],
				issues: [
					issue(71, { labels: ["factory:failed", "factory:ready"], blockedBy: [594] }),
					issue(72, { labels: ["factory:ready", "factory:failed", "blocked:decision"] }),
				],
			});
			const retry = "factory:ready beside factory:failed: a retry, kept factory:ready";
			expect(d.moves).toEqual([
				{ issue: 71, from: ["ready", "failed"], to: "ready", why: retry },
				{ issue: 72, from: ["ready", "failed"], to: "ready", why: retry },
			]);
			expect(d.dispatch).toBeNull();
			expect(d.skipped).toEqual([
				{ number: 71, why: "blocked by #594" },
				{ number: 72, why: "carries blocked:decision" },
			]);
		});

		it("moves factory:review whose PR closed unmerged to factory:failed, and leaves a merged or open one", () => {
			const at = (n) => issue(n, { labels: ["factory:review"] });
			const closed = [
				{ number: 601, head: { ref: "75-x" }, merged_at: null },
				{ number: 590, head: { ref: "75-x" }, merged_at: "2026-11-20T10:00:00Z" },
				{ number: 602, head: { ref: "76-x" }, merged_at: "2026-11-22T10:00:00Z" },
			];
			const d = decide({
				issues: [at(75), at(76), at(77), at(78)],
				pulls: [pull(603, "77-x", BOT)],
				closed,
			});
			expect(d.moves).toEqual([
				{ issue: 75, from: ["review"], to: "failed", why: "PR #601 closed unmerged" },
			]);
		});

		it("reconciles while a factory run is going, and with the switch off writes nothing", () => {
			const issues = [issue(79, { state: "closed" })];
			const busy = decide({ issues: [...issues, working(9, "2026-11-28T11:00:00Z")] });
			expect(busy.dispatch).toBeNull();
			expect(busy.moves).toHaveLength(1);
			expect(decide({ enabled: "false", issues }).moves).toEqual([]);
		});

		it("chooses from the labels as reconciled", () => {
			const d = decide({
				items: [item(80, { priority: "P0" }), item(81)],
				issues: [issue(80, { labels: ["factory:ready", "factory:review"] }), issue(81)],
				pulls: [],
			});
			expect(d.dispatch).toBe(81);
			expect(d.moves.map((m) => [m.issue, m.to])).toEqual([
				[80, "review"],
				[81, "working"],
			]);
		});
	});

	// A revise run (#588, D12): the reviewer's newest verdict on a factory PR's head asks for fixes.
	describe("revise runs", () => {
		it("moves the PR's issue (its branch's number) to factory:working", () => {
			const d = decide({ issues: [claimed(586)], pulls: [atHead(586)], reviews: [review(586)] });
			expect(d.fix).toEqual({ pr: 586, head: HEAD, mode: "revise" });
			expect(d.moves).toEqual([
				{ issue: 586, from: ["review"], to: "working", why: "fix round on PR #586" },
			]);
		});

		it("reads a 'merge after fixes' verdict left as a comment, and takes the lowest PR first", () => {
			const reviews = [review(590, { state: "COMMENTED" }), review(586)];
			const issues = [claimed(586), claimed(590)];
			const d = decide({ issues, pulls: [atHead(590), atHead(586)], reviews });
			expect(d.fix.pr).toBe(586);
			expect(decide({ issues, pulls: [atHead(590)], reviews }).fix.pr).toBe(590);
		});

		it("never picks a lane PR, opened as the App but with commits of its own", () => {
			const lane = { ...atHead(586), factory: false, factory_authored: false };
			const d = decide({
				issues: [issue(10), claimed(586)],
				pulls: [lane],
				reviews: [review(586)],
			});
			expect(d).toMatchObject({ fix: null, dispatch: 10, fixSkipped: [] });
		});

		it("ignores a verdict on an older head, or one that doesn't ask for fixes", () => {
			const pulls = [atHead(586)];
			for (const r of [
				review(586, { commit: OLD }),
				review(586, { state: "APPROVED", body: "merge: PR #586" }),
				review(586, { state: "COMMENTED", body: "merge after admin review: PR #586" }),
			]) {
				const d = decide({ issues: [issue(10), claimed(586)], pulls, reviews: [r] });
				expect(d).toMatchObject({ fix: null, dispatch: 10 });
			}
		});
	});

	// D11, D12 (#710): PRs before issues, conflicts before revisions.
	describe("PR runs: conflicts before revisions", () => {
		const routine = decide;

		it("fires a conflict before a revision, whatever their numbers, and a conflict before an issue", () => {
			const pulls = [atHead(586), atHead(590, { mergeable: false })];
			const d = routine({
				pulls,
				reviews: [review(586)],
				issues: [issue(10), claimed(586), claimed(590)],
			});
			expect(d).toMatchObject({ dispatch: null, fix: { pr: 590, head: HEAD, mode: "conflict" } });
			expect(d.reason).toBe("conflict on PR #590 at f6cd23e");
			expect(d.moves).toEqual([
				{ issue: 590, from: ["review"], to: "working", why: "conflict on PR #590" },
			]);
			const next = routine({
				pulls: [atHead(586)],
				reviews: [review(586)],
				issues: [claimed(586)],
			});
			expect(next.fix).toMatchObject({ pr: 586, mode: "revise" });
			expect(next.reason).toBe("revise PR #586 at f6cd23e");
		});

		it("runs a conflict with changes requested as one revise run, in the conflicts' place (D12)", () => {
			const pulls = [atHead(586, { mergeable: false }), atHead(590, { mergeable: false })];
			const d = routine({
				pulls,
				reviews: [review(590)],
				issues: [claimed(586), claimed(590)],
			});
			expect(d.fix).toMatchObject({ pr: 586, mode: "conflict" });
			const both = routine({ pulls: [pulls[1]], reviews: [review(590)], issues: [claimed(590)] });
			expect(both.fix).toMatchObject({ pr: 590, mode: "revise" });
			const ahead = routine({
				pulls: [atHead(580), pulls[1]],
				reviews: [review(580), review(590)],
				issues: [claimed(580), claimed(590)],
			});
			expect(ahead.fix).toMatchObject({ pr: 590, mode: "revise" });
		});

		it("fires a routine PR run past the open-PR cap, which holds only new issues (D16)", () => {
			const others = [1, 2, 3].map((n) => atHead(600 + n));
			const pulls = [...others, atHead(590, { mergeable: false })];
			const d = routine({ pulls, issues: [issue(10), claimed(590)] });
			expect(d).toMatchObject({ open: 4, cap: 4, fix: { pr: 590, mode: "conflict" } });
			const revise = routine({
				pulls: [...others, atHead(586)],
				reviews: [review(586)],
				issues: [claimed(586)],
			});
			expect(revise).toMatchObject({ open: 4, fix: { pr: 586, mode: "revise" } });
		});

		it("never fires twice on one head: a run claimed since the head was pushed holds it", () => {
			const pulls = [atHead(590, { mergeable: false })];
			const d = routine({ pulls, issues: [claimed(590, "2026-11-28T10:30:00Z")] });
			expect(d).toMatchObject({ fix: null, dispatch: null });
			expect(d.fixSkipped).toEqual([
				{
					pr: 590,
					why: "a run was claimed on #590 at 2026-11-28T10:30:00Z, after its head f6cd23e; its stop, if it recorded one, is PR #590's newest `FACTORY stopped` comment",
				},
			]);
		});

		it("fires no PR run it couldn't record: no claimable issue, or no head date", () => {
			const pulls = [atHead(590, { mergeable: false })];
			const why = "its branch names no open issue at factory:review to claim";
			const none = routine({ pulls, issues: [issue(10)] });
			expect(none.fix).toBeNull();
			expect(none.fixSkipped).toEqual([{ pr: 590, why }]);
			// No claim time is read for ready or failed, so the guard couldn't see an earlier run.
			for (const label of ["factory:ready", "factory:failed"]) {
				const d = routine({ pulls, issues: [issue(590, { labels: [label] })] });
				expect(d.fixSkipped).toEqual([{ pr: 590, why }]);
			}
			const undated = routine({
				pulls: [atHead(590, { mergeable: false, date: null })],
				issues: [claimed(590)],
			});
			expect(undated.fixSkipped).toEqual([{ pr: 590, why: "its head's date wasn't read" }]);
		});

		// #711, folded in from PR #735's review: since #735 the admin's Request changes wakes the
		// sweep through review-handoff.yml, so it must select a revise run as the reviewer's does.
		it("selects a revise run on the admin's Request changes, often with no body (#711)", () => {
			const admin = (over) => review(586, { login: "sssoto17", body: "", ...over });
			const pulls = [atHead(586)];
			const issues = [claimed(586)];
			const d = routine({ pulls, issues, reviews: [admin()] });
			expect(d.fix).toEqual({ pr: 586, head: HEAD, mode: "revise" });
			expect(d.reason).toBe("revise PR #586 at f6cd23e");
			// The newest verdict of the two wins: the admin's empty Approve after the reviewer's
			// Request changes holds, and the admin's plain comment review is no verdict.
			const later = { at: "2026-11-22T23:00:00Z" };
			const approved = [review(586), admin({ state: "APPROVED", ...later })];
			expect(routine({ pulls, issues, reviews: approved }).fix).toBeNull();
			const commented = [admin(), admin({ state: "COMMENTED", body: "a note", ...later })];
			expect(routine({ pulls, issues, reviews: commented }).fix).toMatchObject({ pr: 586 });
			// On an older head it asks for nothing, as the reviewer's doesn't.
			expect(routine({ pulls, issues, reviews: [admin({ commit: OLD })] }).fix).toBeNull();
		});

		it("never selects a run on a third account's Request changes", () => {
			const reviews = [review(586, { login: "someone", body: "please change everything" })];
			const d = routine({ pulls: [atHead(586)], issues: [claimed(586)], reviews });
			expect(d).toMatchObject({ fix: null, fixSkipped: [] });
		});
	});

	// D7, D16 (#710): the routine leaves no run GitHub lists, so its factory:working claim is the run.
	// #1113: a factory run over the split size opens one PR per part, all from `<n>-` branches.
	describe("a stack is one PR", () => {
		const stack = (n, prs, over = {}) =>
			prs.map((number, i) => ({
				...atHead(number, over[number]),
				head: { ref: i === prs.length - 1 ? `${n}-x` : `${n}-x-p${i + 1}`, sha: HEAD },
			}));

		it("counts a stack once against the open-PR cap", () => {
			const pulls = [...stack(700, [801, 802, 803, 804]), factoryPull(601), factoryPull(602)];
			expect(decide({ pulls })).toMatchObject({ dispatch: 10, open: 3, lanes: 0 });
			const full = decide({ pulls: [...pulls, ...stack(701, [805, 806])] });
			expect(full).toMatchObject({ dispatch: null, open: 4 });
		});

		it("fires one revise run on the lowest part sent back", () => {
			const reviews = [review(803), review(802)];
			const d = decide({ pulls: stack(700, [801, 802, 803]), reviews, issues: [claimed(700)] });
			expect(d.fix).toEqual({ pr: 802, head: HEAD, mode: "revise" });
			expect(d.moves).toMatchObject([{ issue: 700, to: "working" }]);
		});

		it("reads a verdict given after the last claim as new on a part whose head didn't move", () => {
			const issues = [claimed(700, "2026-11-28T10:30:00Z")];
			const pulls = stack(700, [801, 802]);
			const seen = [review(801, { at: "2026-11-28T10:20:00Z" })];
			const held = decide({ pulls, issues, reviews: seen });
			expect(held.fix).toBeNull();
			expect(held.fixSkipped[0].why).toMatch(/^a run was claimed on #700 .* and its verdict;/);
			const later = [review(801, { at: "2026-11-28T10:40:00Z" })];
			expect(decide({ pulls, issues, reviews: later }).fix).toMatchObject({ pr: 801 });
			// A lone PR keeps the rule of one run per head.
			const alone = decide({
				pulls: [atHead(586)],
				issues: [claimed(586, "2026-11-28T10:30:00Z")],
				reviews: [review(586, { at: "2026-11-28T10:40:00Z" })],
			});
			expect(alone.fix).toBeNull();
		});

		// What stack-conflicts.mjs finds: the stack of `parts` conflicts from part `pr` up.
		const conflictOf = (parts, pr) => ({ stack: 9, parts, pr, head: HEAD, files: ["a.md"] });

		it("fires one conflict run on the part that conflicts, before any revision", () => {
			const pulls = [atHead(586), ...stack(700, [801, 802, 803])];
			const conflicts = [conflictOf([801, 802, 803], 802)];
			const issues = [claimed(586), claimed(700)];
			const d = decide({ pulls, conflicts, issues, reviews: [review(586)] });
			expect(d.fix).toEqual({ pr: 802, head: HEAD, mode: "conflict" });
			expect(d.moves).toMatchObject([{ issue: 700, to: "working" }]);
			expect(d.comments).toEqual([]);
		});

		it("reads a stack's conflict from the check, never from a part's mergeable", () => {
			const pulls = stack(700, [801, 802], { 801: { mergeable: false } });
			expect(decide({ pulls, issues: [claimed(700)] })).toMatchObject({
				fix: null,
				fixSkipped: [],
			});
		});

		it("runs a conflict beside a part sent back as that part's one revise run (D12)", () => {
			const conflicts = [conflictOf([801, 802], 801)];
			const pulls = [atHead(586, { mergeable: false }), ...stack(700, [801, 802])];
			const issues = [claimed(700)];
			const d = decide({ pulls, conflicts, issues, reviews: [review(802)] });
			expect(d.fix).toMatchObject({ pr: 802, mode: "revise" });
		});

		it("holds a conflict run only when one was claimed after every part's head", () => {
			const conflicts = [conflictOf([801, 802], 801)];
			const at = (date) => stack(700, [801, 802], { 802: { date } });
			const issues = [claimed(700, "2026-11-28T10:30:00Z")];
			const held = decide({ pulls: at("2026-11-28T10:20:00Z"), conflicts, issues });
			expect(held.fix).toBeNull();
			expect(held.fixSkipped).toMatchObject([{ pr: 801 }]);
			// A revise run moved the part above since, and left this one's head alone.
			const moved = decide({ pulls: at("2026-11-28T10:40:00Z"), conflicts, issues });
			expect(moved.fix).toMatchObject({ pr: 801, mode: "conflict" });
		});

		it("comments on a stack that isn't all the factory's, even while a run is live", () => {
			const lane = conflictOf([901, 902], 901);
			const mixed = conflictOf([801, 802], 802);
			const pulls = [...stack(700, [801, 802]), lanePull(901), lanePull(902)];
			pulls[0] = { ...pulls[0], factory: false };
			const conflicts = [lane, mixed];
			const d = decide({ pulls, conflicts, issues: [claimed(700)] });
			expect(d).toMatchObject({ fix: null, comments: [lane, mixed] });
			const live = decide({ pulls, conflicts, issues: [working(5, "2026-11-28T11:00:00Z")] });
			expect(live).toMatchObject({ dispatch: null, comments: [lane, mixed] });
			// A part that closed since the stack was read: the next sweep judges it.
			expect(decide({ pulls: pulls.slice(0, 3), conflicts }).comments).toEqual([mixed]);
		});

		it("leaves a stack with a part a lane or the admin pushed to", () => {
			const pulls = stack(700, [801, 802]);
			pulls[1] = { ...pulls[1], factory: false };
			const d = decide({ pulls, reviews: [review(801)], issues: [claimed(700)] });
			expect(d.fix).toBeNull();
			expect(d.fixSkipped).toEqual([
				{ pr: 801, why: "its stack's part PR #802 has commits that aren't the factory's" },
			]);
		});
	});

	describe("the routine's claim", () => {
		const routine = decide;

		it("holds every new run while a claim younger than 3 hours is live (one run at a time)", () => {
			const d = routine({ issues: [issue(10), working(73, "2026-11-28T09:00:01Z")] });
			expect(d).toMatchObject({ dispatch: null, fix: null, moves: [] });
			expect(d.reason).toBe("#73 is at factory:working: a routine run is live");
			const unread = routine({ issues: [issue(10), working(73, null)] });
			expect(unread.reason).toBe("#73 is at factory:working: a routine run is live");
		});

		it("clears a claim 3 hours old, whatever woke the sweep, and goes on", () => {
			const d = routine({
				issues: [
					issue(10),
					working(73, "2026-11-28T09:00:00Z"),
					working(74, "2026-11-28T08:00:00Z"),
				],
				pulls: [pull(586, "74-x", BOT)],
			});
			expect(d.moves).toEqual([
				{
					issue: 73,
					from: ["working"],
					to: "failed",
					why: "stale: factory:working since 2026-11-28T09:00:00Z, over 3 h",
					since: "2026-11-28T09:00:00Z",
				},
				{
					issue: 74,
					from: ["working"],
					to: "review",
					why: "stale: factory:working since 2026-11-28T08:00:00Z, over 3 h; PR #586 is open",
				},
				{ issue: 10, from: ["ready"], to: "working", why: "dispatched" },
			]);
			expect(d.dispatch).toBe(10);
		});

		// Read from sweep.yml's repository_dispatch runs, not from what woke this sweep, so a pending
		// factory-done sweep that a newer sweep replaced still ends the claim.
		it("ends the live claim once a factory-done arrived after it, whatever woke the sweep", () => {
			const issues = [issue(10), working(74, "2026-11-28T11:00:00Z")];
			const pulls = [pull(586, "74-x", BOT)];
			const d = routine({ issues, pulls, done: [{ created_at: "2026-11-28T11:30:00Z" }] });
			expect(d.moves[0]).toEqual({
				issue: 74,
				from: ["working"],
				to: "review",
				why: "the routine run ended (factory-done at 2026-11-28T11:30:00Z); PR #586 is open",
			});
			expect(d.dispatch).toBe(10);
			const earlier = routine({ issues, pulls, done: [{ created_at: "2026-11-28T10:59:00Z" }] });
			expect(earlier).toMatchObject({ dispatch: null, moves: [] });
			expect(earlier.reason).toBe("#74 is at factory:working: a routine run is live");
		});
	});

	it("dispatches nothing when no issue is eligible", () => {
		const d = decide({ items: [item(50)], issues: [issue(50, { blockedBy: [49] })] });
		expect(d).toMatchObject({ dispatch: null, eligible: [], reason: "no eligible issue" });
	});
});

// D11 (#710): what woke the sweep, from the env sweep.yml's decide step hands it. Each trigger is
// only a wake: the sweep reads the board afresh, and only factory-done changes the choice.
describe("readWake", () => {
	it.each([
		[
			"the hourly schedule",
			{ SWEEP_EVENT: "schedule" },
			{ event: "schedule", pr: null, issue: null },
		],
		[
			"an issue labelled factory:ready",
			{ SWEEP_EVENT: "issues", SWEEP_LABEL: "factory:ready", SWEEP_ISSUE: "605" },
			{ event: "factory-ready", pr: null, issue: 605 },
		],
		["a push to main", { SWEEP_EVENT: "push" }, { event: "push", pr: null, issue: null }],
		[
			"the routine's factory-done",
			{ SWEEP_EVENT: "repository_dispatch", SWEEP_ACTION: "factory-done" },
			{ event: "factory-done", pr: null, issue: null },
		],
		[
			"the review hand-off, carrying the PR number",
			{
				SWEEP_EVENT: "workflow_run",
				SWEEP_RUN_WORKFLOW: "review-handoff",
				SWEEP_RUN_TITLE: "review-handoff #586",
			},
			{ event: "review", pr: 586, issue: null },
		],
		[
			"the admin's dispatch",
			{ SWEEP_EVENT: "workflow_dispatch" },
			{ event: "dispatch", pr: null, issue: null },
		],
	])("reads %s", (_n, env, wake) => {
		expect(readWake(env)).toEqual(wake);
	});

	it.each([
		["another label", { SWEEP_EVENT: "issues", SWEEP_LABEL: "chore", SWEEP_ISSUE: "605" }],
		[
			"a hand-off title of another shape",
			{
				SWEEP_EVENT: "workflow_run",
				SWEEP_RUN_WORKFLOW: "review-handoff",
				SWEEP_RUN_TITLE: "review-handoff #586; rm -rf",
			},
		],
		[
			"a repository_dispatch of another type",
			{ SWEEP_EVENT: "repository_dispatch", SWEEP_ACTION: "other" },
		],
		[
			"a workflow_run of another workflow",
			{
				SWEEP_EVENT: "workflow_run",
				SWEEP_RUN_WORKFLOW: "factory",
				SWEEP_RUN_TITLE: "factory #605",
			},
		],
		["no event", {}],
	])("reads %s as a plain sweep that names no number", (_n, env) => {
		expect(readWake(env)).toEqual({ event: "other", pr: null, issue: null });
	});
});

describe("sweep.yml's labels job (#619)", () => {
	const sweepYml = readFileSync(new URL("../../workflows/sweep.yml", import.meta.url), "utf8");

	// ADR-0012, section 9: a comment that fails holds no run back.
	it("comments on stacks in a job no other waits for, with a pull-requests-only App token", () => {
		const comment = /^ {2}comment:\n[\s\S]*?(?=^ {2}\S)/m.exec(sweepYml)[0];
		expect(comment).toMatch(/^ {4}environment: factory$/m);
		expect(comment.match(/permission-.*/g)).toEqual(["permission-pull-requests: write"]);
		expect(comment).toContain("COMMENTS: ${{ needs.select.outputs.comments }}");
		expect(comment).toContain("run: node .github/scripts/stack-conflicts.mjs comment");
		expect(sweepYml).toContain("comments: ${{ steps.decide.outputs.comments }}");
		expect(sweepYml).not.toMatch(/needs: .*comment/);
	});

	// #619: the moves are written before the fire, with an App token that can write issues only.
	it("writes the label moves in their own job, before the fire, with an issues-only App token", () => {
		const job = (name) =>
			sweepYml.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  \\S|(?![\\s\\S]))`, "m"))[0];
		const labels = job("labels");
		expect(labels).toMatch(/^ {4}needs: select\n/m);
		expect(labels).toMatch(/^ {4}environment: factory$/m);
		expect(labels).toMatch(/permission-issues: write\n/);
		expect(labels).not.toMatch(/permission-(contents|pull-requests|actions)/);
		expect(labels).toContain("LABELS: ${{ needs.select.outputs.labels }}");
		expect(labels).toContain("bash .github/scripts/factory-label.sh");
		expect(labels).toContain(`FROM=$(jq -r '.from' <<<"$m")`);
		expect(labels).toContain(`SINCE=$(jq -r '.since // ""' <<<"$m")`);
		expect(job("select")).toContain("labels: ${{ steps.decide.outputs.labels }}");
		const fire = job("fire");
		expect(fire).toMatch(/^ {4}needs: \[select, labels\]\n/m);
		expect(fire).toContain("needs.labels.result == 'success' || needs.labels.result == 'skipped'");
		expect(fire).not.toMatch(/environment:|FACTORY_APP_PRIVATE_KEY/);
		expect(sweepYml.replace(job("comment"), "").match(/FACTORY_APP_PRIVATE_KEY/g)).toHaveLength(1);
	});
});

describe("factory-sweep.mjs", () => {
	let dir;
	afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

	// Each App's PR gets commits/<n>.json, from `commits` (null: none) or else from its marks.
	const cli = (env, { commits = {}, ...files } = {}) => {
		dir = mkdtempSync(join(tmpdir(), "factory-sweep-"));
		mkdirSync(join(dir, "commits"));
		for (const p of (files.pulls ?? []).filter((x) => x.user.login === BOT)) {
			const list = commits[p.number] === undefined ? commitsOf(p) : commits[p.number];
			if (list) writeFileSync(join(dir, "commits", `${p.number}.json`), JSON.stringify(list));
		}
		const data = {
			items: [item(60)],
			issues: [issue(60)],
			pulls: [],
			closed: [],
			refs: [],
			reviews: [],
			done: [],
			conflicts: [],
			...files,
		};
		for (const [k, v] of Object.entries(data))
			writeFileSync(join(dir, `${k}.json`), JSON.stringify(v));
		writeFileSync(join(dir, "out"), "");
		writeFileSync(join(dir, "summary"), "");
		const res = spawnSync("node", [SCRIPT], {
			encoding: "utf8",
			env: {
				PATH: process.env.PATH,
				SWEEP_DIR: dir,
				GITHUB_OUTPUT: join(dir, "out"),
				GITHUB_STEP_SUMMARY: join(dir, "summary"),
				...env,
			},
		});
		return {
			code: res.status,
			log: res.stdout + res.stderr,
			out: readFileSync(join(dir, "out"), "utf8"),
			summary: readFileSync(join(dir, "summary"), "utf8"),
		};
	};

	it("writes the issue to dispatch, a SWEEP line and the job summary", () => {
		const pulls = [factoryPull(7), lanePull(8), lanePull(9)];
		const r = cli({ FACTORY_ENABLED: "true" }, { pulls });
		expect(r.code).toBe(0);
		expect(r.out).toBe(
			'issue=60\npr=\nhead=\nmode=issue\nlabels=[{"issue":60,"from":"ready","to":"working","why":"dispatched"}]\ncomments=[]\n',
		);
		expect(r.log).toMatch(/^LABELS #60 factory:ready -> factory:working \(dispatched\)$/m);
		expect(r.log).toMatch(/^SWEEP dispatch #60 \(P2\) factory=1 cap=4 lanes=2 \(not counted\)$/m);
		expect(r.summary).toContain("- Switch: on");
		expect(r.summary).toContain("- Open factory PRs: 1 of 4");
		expect(r.summary).toContain("- Open lane PRs, not counted against the cap: 2");
		expect(r.summary).toContain("1. #60 (P2)");
		expect(r.summary).toContain("Chosen: #60 (the fire job sends it)");
		expect(r.summary).toContain("- #60 factory:ready -> factory:working (dispatched)");
	});

	it("says in the SWEEP line and the summary why the cap holds a new issue back", () => {
		const pulls = [...[1, 2, 3, 4].map((n) => factoryPull(600 + n)), lanePull(645)];
		const r = cli({ FACTORY_ENABLED: "true" }, { pulls });
		expect([r.code, r.out]).toEqual([0, "issue=\npr=\nhead=\nmode=\nlabels=[]\ncomments=[]\n"]);
		expect(r.log).toMatch(
			/^SWEEP none: open-PR cap reached: 4 open factory PRs, cap 4 factory=4 cap=4 lanes=1 \(not counted\)$/m,
		);
		expect(r.summary).toContain("- Open factory PRs: 4 of 4");
		expect(r.summary).toContain("- Open lane PRs, not counted against the cap: 1");
		expect(r.summary).toContain("Fired: none (open-PR cap reached: 4 open factory PRs, cap 4)");
	});

	it("hands on when the run that failed was claimed, so its stop reason can be quoted", () => {
		const issues = [working(61, "2026-11-28T09:00:00Z")];
		const done = [{ created_at: "2026-11-28T09:30:00Z" }];
		const r = cli({ FACTORY_ENABLED: "true" }, { items: [], issues, done });
		const labels = JSON.parse(/^labels=(.*)$/m.exec(r.out)[1]);
		expect(labels).toEqual([
			{
				issue: 61,
				from: "working",
				to: "failed",
				why: "the routine run ended (factory-done at 2026-11-28T09:30:00Z)",
				since: "2026-11-28T09:00:00Z",
			},
		]);
	});

	it("writes a reconcile move to none as a null, and logs it", () => {
		const issues = [issue(61, { state: "closed", labels: ["factory:working"] })];
		const r = cli({ FACTORY_ENABLED: "true" }, { items: [], issues });
		expect(r.out).toMatch(
			/^labels=\[\{"issue":61,"from":"working","to":null,"why":"the issue is closed"\}\]$/m,
		);
		expect(r.log).toMatch(/^LABELS #61 factory:working -> none \(the issue is closed\)$/m);
	});

	it("writes an empty issue and says why when the switch is off, without reading the files", () => {
		const r = cli({ FACTORY_ENABLED: "false", SWEEP_DIR: "/nonexistent" });
		expect(r.code).toBe(0);
		expect(r.out).toBe("issue=\npr=\nhead=\nmode=\nlabels=[]\ncomments=[]\n");
		expect(r.log).toMatch(/^SWEEP none: switch off: FACTORY_ENABLED is "false"$/m);
		expect(r.summary).toContain("- Switch: off");
	});

	it("writes the revise run's PR and head, and a SWEEP line naming the PRs it skipped", () => {
		const pulls = [atHead(586), atHead(587)];
		const reviews = [review(586), review(587)];
		const issues = [claimed(586, "2026-11-28T10:30:00Z"), claimed(587)];
		const r = cli({ FACTORY_ENABLED: "true" }, { pulls, reviews, issues });
		expect(r.code).toBe(0);
		const labels = '[{"issue":587,"from":"review","to":"working","why":"fix round on PR #587"}]';
		expect(r.out).toBe(
			`issue=\npr=587\nhead=${HEAD}\nmode=revise\nlabels=${labels}\ncomments=[]\n`,
		);
		const skipped =
			"a run was claimed on #586 at 2026-11-28T10:30:00Z, after its head f6cd23e; its stop, if it recorded one, is PR #586's newest `FACTORY stopped` comment";
		expect(r.log.split("\n").find((l) => l.startsWith("SWEEP "))).toBe(
			`SWEEP revise PR #587 at f6cd23e factory=2 cap=4 lanes=0 (not counted); skipped PR #586: ${skipped}`,
		);
		expect(r.summary).toContain(`- PR #586: ${skipped}`);
		expect(r.summary).toContain("Chosen: a revise PR #587 at f6cd23e");
	});

	it("writes the routine's mode, and names the wake in the SWEEP line", () => {
		const pulls = [{ ...factoryPull(590), mergeable: false, head_date: "2026-11-28T10:00:00Z" }];
		const issues = [issue(590, { labels: ["factory:review"], workingSince: null })];
		const r = cli({ FACTORY_ENABLED: "true", SWEEP_EVENT: "push" }, { pulls, issues });
		const labels = '[{"issue":590,"from":"review","to":"working","why":"conflict on PR #590"}]';
		expect([r.code, r.out]).toEqual([
			0,
			`issue=\npr=590\nhead=${HEAD}\nmode=conflict\nlabels=${labels}\ncomments=[]\n`,
		]);
		const sweepLine = r.log.split("\n").find((l) => l.startsWith("SWEEP "));
		expect(sweepLine).toBe(
			"SWEEP conflict on PR #590 at f6cd23e factory=1 cap=4 lanes=0 (not counted); woken by a push to main",
		);
		expect(r.summary).toContain("- Woken by: a push to main");
	});

	it("hands on the stacks to comment on, and names each in the log and the summary", () => {
		const conflicts = [{ stack: 9, parts: [8, 9], pr: 9, head: HEAD, files: ["a\nb.md"] }];
		const r = cli({ FACTORY_ENABLED: "true" }, { pulls: [lanePull(8), lanePull(9)], conflicts });
		const line = r.out.split("\n").find((l) => l.startsWith("comments="));
		expect(JSON.parse(line.slice("comments=".length))).toEqual(conflicts);
		expect(r.log).toMatch(/^STACK #9 in conflict from PR #9, not the factory's: a comment$/m);
		expect(r.summary).toContain("- stack #9: the conflict starts in PR #9");
	});

	it("names the PR a review hand-off carried", () => {
		const r = cli({
			FACTORY_ENABLED: "true",
			SWEEP_EVENT: "workflow_run",
			SWEEP_RUN_WORKFLOW: "review-handoff",
			SWEEP_RUN_TITLE: "review-handoff #586",
		});
		expect(r.log).toMatch(/; woken by changes requested on PR #586 \(the review hand-off\)$/m);
	});

	it("fails rather than guess on a file that isn't the JSON array it expects", () => {
		const r = cli({ FACTORY_ENABLED: "true" }, { items: { message: "Bad credentials" } });
		expect(r.code).toBe(2);
		expect(r.out).toBe("");
	});

	it("fails rather than guess when an App's PR has no commits file", () => {
		const r = cli({ FACTORY_ENABLED: "true" }, { pulls: [factoryPull(7)], commits: { 7: null } });
		expect(r.code).toBe(2);
		expect(r.out).toBe("");
	});

	// #781, Q5: every page of a PR's commits is one list, so a lane commit on page 2 makes it mixed.
	it("reads a PR whose lane commit is on page 2 as mixed: counted against the cap, no PR run", () => {
		const page1 = Array.from({ length: 100 }, (_, i) =>
			commit("sssoto17@users.noreply.github.com", undefined, {
				message: `feat: ${i}\n\nFactory-Run: issue 5`,
				sha: `${i}`,
			}),
		);
		const page2 = [commit(LANE_EMAIL, LANE_EMAIL, { sha: HEAD, date: "2026-11-30T10:00:00Z" })];
		// Issue 5 is at factory:review, claimed before the head: a PR run can claim it (#710).
		const issues = [issue(60), claimed(5)];
		const files = { pulls: [factoryPull(5)], reviews: [review(5)], issues };
		const mixed = cli(
			{ FACTORY_ENABLED: "true" },
			{ ...files, commits: { 5: [...page1, ...page2] } },
		);
		expect(mixed.out).toMatch(/^issue=60\npr=\n/);
		expect(mixed.log).toMatch(
			/^SWEEP dispatch #60 \(P2\) factory=1 cap=4 lanes=0 \(not counted\)$/m,
		);
		// The same PR with a factory commit as its head instead is the factory's own, and gets its
		// revise run.
		const head = commit("sssoto17@users.noreply.github.com", undefined, {
			message: "fix: x\n\nFactory-Run: revise 5",
			sha: HEAD,
			date: "2026-11-30T10:00:00Z",
		});
		const own = cli({ FACTORY_ENABLED: "true" }, { ...files, commits: { 5: [...page1, head] } });
		expect(own.out).toMatch(/^issue=\npr=5\n/);
	});
});

describe("factory-sweep-gather.sh", () => {
	let dir;
	afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

	// A fake gh on PATH that logs each call's path and token, and answers as gh would after its
	// --jq: the fields give the Priority id, the factory:<state>
	// issues FAKE_<STATE> (each default empty), #70's blocked_by the open #594, the closed PRs
	// FAKE_CLOSED (default []), and each other paginated `--jq '.[] | …'` read prints nothing, as gh
	// does for an empty page.
	const gather = (env) => {
		dir = mkdtempSync(join(tmpdir(), "factory-sweep-gather-"));
		mkdirSync(join(dir, "bin"));
		const gh = join(dir, "bin", "gh");
		writeFileSync(
			gh,
			`#!/usr/bin/env bash
prev=
for a; do
  case $a in repos/* | users/*) url=$a ;; esac
  [[ $prev == --jq ]] && q=$a
  prev=$a
done
echo "$url token=\${GH_TOKEN}" >>"${join(dir, "calls")}"
# One PR (#710): its mergeable from FAKE_MERGEABLE_<n>, one answer per read, the last repeated.
if [[ $url =~ /pulls/([0-9]+)$ ]]; then
  n=\${BASH_REMATCH[1]}; v=FAKE_MERGEABLE_$n; read -ra seq <<<"\${!v:-null}"
  c="${join(dir, "count")}-$n"; i=$(cat "$c" 2>/dev/null || echo 0); echo $((i + 1)) >"$c"
  ((i < \${#seq[@]})) || i=$((\${#seq[@]} - 1)); echo "\${seq[$i]}"; exit 0
fi
case "$*" in
  *"/fields?"*) echo "\${FAKE_FIELDS:-1,2,3}" ;;
  *"/items?"*) [[ -z \${FAKE_ITEMS-} ]] || jq -r "$q" <<<"$FAKE_ITEMS" ;;
  *"/events?"*) n=\${url#*/issues/}; v=FAKE_EVENTS_\${n%%/*}; jq -r "$q" <<<"\${!v:-[]}" ;;
  *"sweep.yml/runs?"*) echo "\${FAKE_DONE:-[]}" ;;
  *"labels=factory:ready"*) echo "\${FAKE_READY-}" ;;
  *"labels=factory:working"*) echo "\${FAKE_WORKING-}" ;;
  *"labels=factory:review"*) echo "\${FAKE_REVIEW-}" ;;
  *"labels=factory:failed"*) echo "\${FAKE_FAILED-}" ;;
  *"/issues/70/dependencies/blocked_by"*) echo 594 ;;
  *"/stacks?"*) [[ -z \${FAKE_STACKS-} ]] || jq -c "$q" <<<"$FAKE_STACKS" ;;
  *"pulls?state=closed"*) echo "\${FAKE_CLOSED:-[]}" ;;
  *"pulls?state=open"*) echo "\${FAKE_PULLS-}" ;;
  *"/commits"*) n=\${url#*/pulls/}; v=FAKE_COMMITS_\${n%%/*}; jq -c '.[]' <<<"\${!v:-[[]]}" | while read -r page; do jq -r "$q" <<<"$page"; done ;;
  *"/reviews"*) n=\${url#*/pulls/}; v=FAKE_REVIEWS_\${n%%/*}
    if [[ -n \${!v-} ]]; then jq -c "$q" <<<"\${!v}"; else echo '{"pr":7,"state":"CHANGES_REQUESTED"}'; fi ;;
esac
`,
		);
		chmodSync(gh, 0o755);
		writeFileSync(join(dir, "calls"), "");
		const res = spawnSync("bash", [GATHER], {
			encoding: "utf8",
			env: {
				PATH: `${join(dir, "bin")}:${process.env.PATH}`,
				GITHUB_REPOSITORY: "sssoto17/sunny-pastures",
				SWEEP_DIR: join(dir, "sweep"),
				GH_TOKEN: "repo-token",
				PROJECT_GH_TOKEN: "board-token",
				SWEEP_MERGEABLE_WAIT: "0",
				...env,
			},
		});
		return {
			code: res.status,
			log: res.stdout + res.stderr,
			calls: readFileSync(join(dir, "calls"), "utf8"),
		};
	};

	it("reads nothing with the switch off", () => {
		const g = gather({ FACTORY_ENABLED: "false" });
		expect(g.code).toBe(0);
		expect(g.calls).toBe("");
		expect(g.log).toContain("SWEEP gather: switch off, nothing read");
	});

	it("reads over REST, with the board token on the Project's calls only, and never prints a token", () => {
		const g = gather({ FACTORY_ENABLED: "true" });
		expect(g.code).toBe(0);
		expect(g.calls).toContain("users/sssoto17/projectsV2/3/items?per_page=100&fields=1,2,3");
		// #710: the factory-done signals, as sweep.yml's own repository_dispatch runs.
		expect(g.calls).toContain(
			"repos/sssoto17/sunny-pastures/actions/workflows/sweep.yml/runs?event=repository_dispatch&per_page=30 token=repo-token",
		);
		expect(g.log).toMatch(
			/^SWEEP gather: issues=0 pulls=0 closed=0 branches=0 reviews=0 done=0 conflicts=0 items=0$/m,
		);
		const calls = g.calls.trim().split("\n");
		// #715: the only workflow runs read are sweep.yml's own factory-done runs.
		expect(calls).toHaveLength(11);
		expect(calls.filter((c) => c.includes("/actions/"))).toHaveLength(1);
		for (const c of calls) {
			expect(c).toMatch(c.includes("projectsV2") ? /token=board-token$/ : /token=repo-token$/);
		}
		expect(g.log).not.toMatch(/repo-token|board-token/);
		expect(g.calls).not.toMatch(/\/jobs|issues\/comments/);
	});

	// #619: every issue carrying a factory:* label, open or closed, once each, and the open native
	// blockers of the open factory:ready ones.
	it("reads the issues under each factory:* label, and the blockers of the open factory:ready ones", () => {
		const i = (number, labels, state = "open") =>
			JSON.stringify({
				number,
				state,
				labels: labels.map((name) => ({ name })),
				pull_request: null,
			});
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_READY: [
				i(70, ["factory:ready"]),
				i(71, ["factory:ready"], "closed"),
				i(72, ["factory:ready", "factory:failed"]),
			].join("\n"),
			FAKE_FAILED: i(72, ["factory:ready", "factory:failed"]),
			FAKE_WORKING: i(73, ["factory:working"]),
			FAKE_CLOSED: JSON.stringify([{ number: 601, head: { ref: "75-x" }, merged_at: null }]),
		});
		expect(g.code).toBe(0);
		for (const state of ["ready", "working", "review", "failed"]) {
			expect(g.calls).toContain(
				`repos/sssoto17/sunny-pastures/issues?state=all&labels=factory:${state}&per_page=100 token=repo-token`,
			);
		}
		const blockers = g.calls.split("\n").filter((c) => c.includes("blocked_by"));
		expect(blockers).toEqual([
			"repos/sssoto17/sunny-pastures/issues/70/dependencies/blocked_by?per_page=100 token=repo-token",
			"repos/sssoto17/sunny-pastures/issues/72/dependencies/blocked_by?per_page=100 token=repo-token",
		]);
		const issues = JSON.parse(readFileSync(join(dir, "sweep", "issues.json"), "utf8"));
		expect(issues.map((x) => [x.number, x.blocked_by])).toEqual([
			[70, [594]],
			[71, undefined],
			[72, []],
			[73, undefined],
		]);
		const closed = JSON.parse(readFileSync(join(dir, "sweep", "closed.json"), "utf8"));
		expect(closed).toEqual([{ number: 601, head: { ref: "75-x" }, merged_at: null }]);
	});

	// An open PR as `GET …/pulls?state=open` returns it, trimmed.
	const openPr = (number, login = BOT) =>
		JSON.stringify({ number, head: { ref: "x", sha: HEAD }, user: { login } });
	const read = (name) => JSON.parse(readFileSync(join(dir, "sweep", name), "utf8"));
	// The gathered PRs as the sweep marks them (#781): pulls.json, and commits/<n>.json of the App's.
	const markedPulls = () => {
		const pulls = read("pulls.json");
		const app = pulls.filter((p) => p.user.login === BOT);
		return markPulls(
			pulls,
			Object.fromEntries(app.map((p) => [p.number, read(`commits/${p.number}.json`)])),
		);
	};

	// #588, #657: lanes open PRs as sunny-factory[bot] too, so the factory's own are those whose
	// every commit is its bot user's (`factory`, for fix rounds), and the cap counts those with any
	// commit its bot user authored (`factory_authored`). The gather writes every App's PR's commits
	// and reviews; the sweep marks them (#781).
	it("writes the App's PRs' commits and reviews, which mark them by their commits' authors", () => {
		const lane = LANE_EMAIL;
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_PULLS: [openPr(7), openPr(8), openPr(9), openPr(10), openPr(11, "sssoto17")].join("\n"),
			FAKE_COMMITS_7: JSON.stringify([[commit(BOT_EMAIL), commit(BOT_EMAIL)]]),
			FAKE_COMMITS_8: JSON.stringify([[commit(BOT_EMAIL), commit(lane)]]),
			FAKE_COMMITS_9: JSON.stringify([[commit(BOT_EMAIL, lane)]]),
			FAKE_COMMITS_10: JSON.stringify([[commit(lane), commit(lane)]]),
		});
		expect(g.code).toBe(0);
		const reads = g.calls.split("\n").filter((x) => /\/(commits|reviews)\?/.test(x));
		expect(reads).toEqual(
			[7, 8, 9, 10].flatMap((n) => [
				`repos/sssoto17/sunny-pastures/pulls/${n}/commits?per_page=100 token=repo-token`,
				`repos/sssoto17/sunny-pastures/pulls/${n}/reviews?per_page=100 token=repo-token`,
			]),
		);
		expect(read("commits/8.json")).toEqual([commit(BOT_EMAIL), commit(lane)]);
		expect(marks()).toEqual([
			[7, true, true],
			[8, false, true],
			[9, false, true],
			[10, false, false],
			[11, false, false],
		]);
		expect(read("reviews.json")).toHaveLength(4);
	});

	// #711: the admin's Request changes starts a revise run, so the gather keeps the admin's
	// reviews beside the reviewer's, and drops every other account's.
	it("reads the reviewer's and the admin's reviews of a factory PR, and no one else's", () => {
		const byWho = (login, state) => ({
			user: { login },
			state,
			commit_id: "c",
			submitted_at: "2026-11-30T19:58:01Z",
			body: "",
		});
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_PULLS: openPr(7),
			FAKE_COMMITS_7: JSON.stringify([[commit(BOT_EMAIL)]]),
			FAKE_REVIEWS_7: JSON.stringify([
				byWho("sunny-reviewer[bot]", "APPROVED"),
				byWho("someone", "CHANGES_REQUESTED"),
				byWho("sssoto17", "CHANGES_REQUESTED"),
			]),
		});
		expect(g.code).toBe(0);
		const reviews = JSON.parse(readFileSync(join(dir, "sweep", "reviews.json"), "utf8"));
		expect(reviews.map((r) => [r.pr, r.user.login, r.state])).toEqual([
			[7, "sunny-reviewer[bot]", "APPROVED"],
			[7, "sssoto17", "CHANGES_REQUESTED"],
		]);
	});

	// Each gathered PR's number, `factory` and `factory_authored`, as the sweep marks them.
	const marks = () => markedPulls().map((x) => [x.number, x.factory, x.factory_authored]);

	// ADR-0012, section 6 (#710): the routine commits as the admin, so a factory commit is one that
	// carries the trailer `Factory-Run: <mode> <N>`, whoever made it; the bot user's still count.
	it("counts a PR whose commits are only the admin's by the Factory-Run trailer", () => {
		const admin = "sssoto17@users.noreply.github.com";
		const marked = (mode = "issue 605") => ({
			message: `feat: x\n\nFactory-Run: ${mode}\nCo-Authored-By: a`,
		});
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_PULLS: [15, 16, 17, 18].map((n) => openPr(n)).join("\n"),
			FAKE_COMMITS_15: JSON.stringify([
				[commit(admin, admin, marked()), commit(admin, admin, marked("conflict 15"))],
			]),
			FAKE_COMMITS_16: JSON.stringify([[commit(admin, admin, marked()), commit(admin)]]),
			FAKE_COMMITS_17: JSON.stringify([
				[commit(BOT_EMAIL), commit(admin, admin, marked("revise 17"))],
			]),
			FAKE_COMMITS_18: JSON.stringify([
				[
					commit(admin, admin, { message: "x\n\nFactory-Run: issue 605 and more" }),
					commit(admin, admin, { message: "Factory-Run: deploy 1" }),
					commit(admin, admin, { message: "x\nNot-Factory-Run: issue 6" }),
				],
			]),
		});
		expect(g.code).toBe(0);
		expect(marks()).toEqual([
			[15, true, true],
			[16, false, true],
			[17, true, true],
			[18, false, false],
		]);
		// The cap counts them by the marker (D16): three factory PRs, then the fourth reaches it.
		const pulls = markedPulls();
		expect(decide({ pulls })).toMatchObject({ dispatch: 10, open: 3, lanes: 1 });
		const fourth = { ...pulls[0], number: 19 };
		const full = decide({ pulls: [...pulls, fourth] });
		expect(full).toMatchObject({ dispatch: null, open: 4, cap: 4 });
		expect(full.reason).toBe("open-PR cap reached: 4 open factory PRs, cap 4");
	});

	// #723: a commit made the way /factory makes one (factory.md, step 4.3: a message file that
	// already ends in a trailer block, then `--trailer`), read by the whole gather.
	it("counts a PR whose commits the cycle made with git commit --trailer", () => {
		const admin = "sssoto17@users.noreply.github.com";
		const repo = mkdtempSync(join(tmpdir(), "factory-cycle-commit-"));
		const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
		const ident = { GIT_AUTHOR_NAME: "a", GIT_COMMITTER_NAME: "a" };
		Object.assign(env, ident, { GIT_AUTHOR_EMAIL: admin, GIT_COMMITTER_EMAIL: admin });
		const git = (...args) => spawnSync("git", ["-C", repo, ...args], { encoding: "utf8", env });
		try {
			git("init", "-q");
			writeFileSync(
				join(repo, "msg"),
				"feat(x): one (#723)\n\nCo-Authored-By: b <b@example.com>\n",
			);
			git(
				"commit",
				"-q",
				"--allow-empty",
				"-F",
				join(repo, "msg"),
				"--trailer",
				"Factory-Run: issue 723",
			);
			const message = git("log", "-1", "--format=%B").stdout;
			expect(message.trimEnd().split("\n").at(-1)).toBe("Factory-Run: issue 723");
			const g = gather({
				FACTORY_ENABLED: "true",
				FAKE_PULLS: openPr(30),
				FAKE_COMMITS_30: JSON.stringify([[commit(admin, admin, { message })]]),
			});
			expect(g.code).toBe(0);
			expect(marks()).toEqual([[30, true, true]]);
		} finally {
			rmSync(repo, { recursive: true, force: true });
		}
	});

	// D11 (#710): conflicts first, so each factory PR's mergeable, read again while GitHub is still
	// working it out (null); and its head's committer date, the routine's record against a run twice.
	it("reads each factory PR's mergeable, waiting out a null, and its head's date", () => {
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_PULLS: [openPr(20), openPr(21), openPr(22)].join("\n"),
			FAKE_COMMITS_20: JSON.stringify([
				[commit(BOT_EMAIL, BOT_EMAIL, { sha: HEAD, date: "2026-11-28T10:00:00Z" })],
			]),
			FAKE_COMMITS_21: JSON.stringify([
				[
					commit(BOT_EMAIL),
					commit(BOT_EMAIL, BOT_EMAIL, { sha: HEAD, date: "2026-11-28T11:00:00Z" }),
				],
			]),
			FAKE_COMMITS_22: JSON.stringify([[commit(BOT_EMAIL)]]),
			FAKE_MERGEABLE_20: "null null false",
			FAKE_MERGEABLE_21: "true",
		});
		expect(g.code).toBe(0);
		const reads = g.calls.split("\n").filter((c) => /\/pulls\/[0-9]+ /.test(c));
		expect(reads).toEqual([
			...Array(3).fill("repos/sssoto17/sunny-pastures/pulls/20 token=repo-token"),
			"repos/sssoto17/sunny-pastures/pulls/21 token=repo-token",
			...Array(4).fill("repos/sssoto17/sunny-pastures/pulls/22 token=repo-token"),
		]);
		expect(markedPulls().map((x) => [x.number, x.mergeable, x.head_date])).toEqual([
			[20, false, "2026-11-28T10:00:00Z"],
			[21, true, "2026-11-28T11:00:00Z"],
			[22, null, null],
		]);
	});

	// D7, D16 (#710): when each open factory:working or factory:review issue was last claimed.
	it("reads when each open working or review issue was last labelled factory:working", () => {
		const i = (number, label, state = "open") =>
			JSON.stringify({ number, state, labels: [{ name: label }], pull_request: null });
		const ev = (name, at) => ({ event: "labeled", label: { name }, created_at: at });
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_WORKING: [i(80, "factory:working"), i(81, "factory:working", "closed")].join("\n"),
			FAKE_REVIEW: i(82, "factory:review"),
			FAKE_EVENTS_80: JSON.stringify([
				ev("factory:working", "2026-11-28T08:00:00Z"),
				{
					event: "unlabeled",
					label: { name: "factory:working" },
					created_at: "2026-11-28T09:00:00Z",
				},
				ev("chore", "2026-11-28T09:30:00Z"),
				ev("factory:working", "2026-11-28T10:00:00Z"),
			]),
		});
		expect(g.code).toBe(0);
		expect(g.calls.split("\n").filter((c) => c.includes("/events"))).toEqual([
			"repos/sssoto17/sunny-pastures/issues/80/events?per_page=100 token=repo-token",
			"repos/sssoto17/sunny-pastures/issues/82/events?per_page=100 token=repo-token",
		]);
		const issues = JSON.parse(readFileSync(join(dir, "sweep", "issues.json"), "utf8"));
		expect(issues.map((x) => [x.number, x.working_since])).toEqual([
			[80, "2026-11-28T10:00:00Z"],
			[81, undefined],
			[82, null],
		]);
	});

	// D9 (#710): Week and Size beside Priority, and a board without all three fails.
	it("reads each board item's Priority, Week and Size, and fails when a field is missing", () => {
		const value = (name, v) => ({ name, value: v });
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_ITEMS: JSON.stringify([
				{
					content_type: "Issue",
					content: { number: 90, repository_url: REPO },
					fields: [
						value("Priority", { name: { raw: "P1" } }),
						value("Week", { title: { raw: "Wk 6" } }),
						value("Size", { name: { raw: "S" } }),
					],
				},
			]),
		});
		expect(g.code).toBe(0);
		const items = JSON.parse(readFileSync(join(dir, "sweep", "items.json"), "utf8"));
		expect(items).toEqual([
			{ number: 90, repository_url: REPO, priority: "P1", week: "Wk 6", size: "S" },
		]);
		const missing = gather({ FACTORY_ENABLED: "true", FAKE_FIELDS: "1,2" });
		expect(missing.code).toBe(1);
		expect(missing.log).toContain("the board's Priority, Week and Size fields weren't all found");
	});

	// ADR-0012, section 9: each open stack on main, its open parts only, checked against main itself.
	it("writes the open stacks that conflict with main", () => {
		const server = mkdtempSync(join(tmpdir(), "factory-sweep-server-"));
		const repo = join(server, "sssoto17/sunny-pastures");
		const git = (...args) => spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" }).stdout;
		const change = (text) => {
			writeFileSync(join(repo, "a.txt"), text);
			git("add", "-A");
			git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "x");
			return git("rev-parse", "HEAD").trim();
		};
		try {
			mkdirSync(repo, { recursive: true });
			git("init", "-q", "-b", "main");
			git("config", "commit.gpgsign", "false");
			git("config", "uploadpack.allowAnySHA1InWant", "true");
			change("base\n");
			git("switch", "-q", "-c", "part");
			const sha = change("part\n");
			git("switch", "-q", "main");
			change("main\n");
			const part = (number, state) => ({ number, state, head: { sha } });
			const stack = (number, over) => ({
				number,
				open: true,
				base: { ref: "main" },
				pull_requests: [part(number + 1, "closed"), part(number + 2, "open")],
				...over,
			});
			const g = gather({
				FACTORY_ENABLED: "true",
				GITHUB_SERVER_URL: `file://${server}`,
				FAKE_STACKS: JSON.stringify([
					stack(40),
					stack(50, { open: false }),
					stack(60, { base: { ref: "release" } }),
				]),
			});
			expect(g.code).toBe(0);
			expect(read("conflicts.json")).toEqual([
				{ stack: 40, parts: [42], pr: 42, head: sha, files: ["a.txt"] },
			]);
		} finally {
			rmSync(server, { recursive: true, force: true });
		}
	});

	it("carries on without the conflicts when main can't be fetched, and says so", () => {
		const stack = { number: 40, open: true, base: { ref: "main" } };
		const parts = [{ number: 41, state: "open", head: { sha: HEAD } }];
		const g = gather({
			FACTORY_ENABLED: "true",
			GITHUB_SERVER_URL: "file:///nowhere",
			FAKE_STACKS: JSON.stringify([{ ...stack, pull_requests: parts }]),
		});
		expect(g.code).toBe(0);
		expect(g.log).toMatch(/^::warning title=sweep::the stacks weren't checked/m);
		expect(read("conflicts.json")).toEqual([]);
		expect(read("items.json")).toEqual([]);
	});

	// gh --paginate applies --jq to each page: the pages' commits are written as one list (#781).
	it("writes every page of a PR's commits, and marks one with none as neither", () => {
		const g = gather({
			FACTORY_ENABLED: "true",
			FAKE_PULLS: [openPr(12), openPr(13), openPr(14)].join("\n"),
			FAKE_COMMITS_12: JSON.stringify([[commit(BOT_EMAIL)], [commit(BOT_EMAIL)]]),
			FAKE_COMMITS_13: JSON.stringify([[commit("a@b.c")], [commit(BOT_EMAIL)]]),
		});
		expect(g.code).toBe(0);
		expect(read("commits/13.json")).toEqual([commit("a@b.c"), commit(BOT_EMAIL)]);
		expect(read("commits/14.json")).toEqual([]);
		expect(marks()).toEqual([
			[12, true, true],
			[13, false, true],
			[14, false, false],
		]);
	});
});
