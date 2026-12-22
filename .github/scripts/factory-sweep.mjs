#!/usr/bin/env node
// factory-sweep.mjs: the sweep's choice (#108; ADR-0002, area 2, "The factory sweep, built (#108)";
// ADR-0012, sections 1-3). Which one factory routine run, if any, the sweep fires: a PR run on a
// factory PR (conflict or revise), or a new issue. sweep.yml's `select` job runs it after
// .github/scripts/factory-sweep-gather.sh has written what it reads; it never calls GitHub.
// The routine is the only runtime (#715).
//
// In order, the first that holds decides, and each says why in one `SWEEP` line:
// 1. the kill switch (#106): FACTORY_ENABLED anything but `true` fires nothing, before a file is
//    read;
// 2. the open-PR cap (admin, 22 Nov 2026): FACTORY_MAX_OPEN_PRS, default 4 when unset or empty. A
//    value that isn't a whole number fires nothing;
// 3. strictly serial (D16): the routine leaves no run GitHub lists, so an issue still at
//    factory:working after the reconcile is the live run, and nothing more fires (#710);
// 4. a PR run, before any new issue and whatever the cap, since it adds no PR (D16): of the open
//    PRs that are the factory's own, those in conflict first (GitHub's `mergeable` false, read by
//    the gather), then the rest, each by number (D11, #710). A PR whose newest verdict from
//    sunny-reviewer[bot] or the admin (factory-review.mjs: not dismissed, not an empty-bodied
//    line-comment review, the admin's a Request changes or an Approve; #711) is on the PR's
//    current head and is Request changes or starts "merge after fixes" gets a revise run, one in
//    conflict too (D12); one only in conflict gets a conflict run. The factory's own PR is one
//    sunny-factory[bot] opened whose every commit is a factory commit (`factory`, set by
//    markPulls): one carrying the trailer `Factory-Run: <mode> <N>` (ADR-0012, section 6; the
//    routine commits as the admin), or one the App's bot user authored and committed (the
//    retired workflow's commits; factory-rules.mjs classifyCommits). Lanes open their PRs as
//    sunny-factory[bot] too (#336) but commit as themselves, so a lane PR is never picked, nor one
//    a lane or the admin pushed a fix to. The loop guard, stateless like the rest: the sweep's
//    own claim is the record: a PR whose issue was last claimed (factory:working) after its head
//    commit, or with no open labelled issue to claim, or no head date, is skipped, and the SWEEP
//    line says why (for a claimed run, where its recorded stop is: the PR's comment, #820); the
//    rounds limit is the routine's (D7). A stack (#1113; ADR-0012, section 9), an issue's several
//    open PRs, gets one revise run for all its parts, on its lowest part sent back: a verdict given
//    after the claim is one that run may not have read, so it counts as well as the head's push. A
//    stack in conflict with main (conflicts.json, never `mergeable`, which compares a part with the
//    one below) gets one run too: a revise run when a part is sent back, else a conflict run on the
//    part that conflicts, unless a run was claimed after every part's head. A stack with a part that
//    isn't all the factory's gets no run; in conflict, it gets a comment instead (`comments`),
//    whatever else the sweep does;
// 5. backpressure on the review queue: as many open factory PRs (drafts included) as the cap, or
//    more, fires no new issue. A PR that merges or closes lowers the count, and the next sweep
//    goes on. An issue's PRs count once, so a stack is one PR (#1113). A factory PR, the same
//    marker as 4 widened to mixed commits (#657): opened by
//    sunny-factory[bot] with any factory commit (`factory_authored`, set by markPulls), so a
//    factory PR a lane or the admin pushed a fix to still counts, since a factory run made it.
//    Lane PRs, opened as sunny-factory[bot] with none of its commits, aren't counted: the SWEEP
//    line and the summary show both numbers;
// 6. the eligible issues (admin, 23 Nov 2026, #619): `factory:ready` is the only gate. An open
//    issue (not a PR) whose one factory:* label, after the reconcile, is factory:ready, opened by
//    the owner or a collaborator, with no `blocked:*` label, no open native blocker
//    (`blocked_by`, read by the gather), no open PR from a `<n>-` branch and no `<n>-` branch
//    (factory-rules.mjs refusal). Status, Mode and Track aren't read: any column qualifies. A run
//    that opens no PR ends at factory:failed (the reconcile, below), so it isn't picked again
//    until the admin adds factory:ready (a retry: the reconcile drops factory:failed). Ordered
//    (D9, #710) by Priority (P0 first), then Week (the iteration "Wk <n>", earliest first), then
//    Size (S, M, L), each unset last, then board order (the order the REST items list returns
//    them; an issue not on the board last, by number). The first is fired; the routine's triage
//    reads it again.
//
// Before any of 2 to 6, the reconcile (#619): every issue carrying a factory:* label (ready,
// working, review, failed; at most one at a time) is checked against the claim and PRs, and the
// drift is fixed: a closed issue loses every factory:* label; factory:ready beside factory:failed
// (those two only) is the admin's retry and keeps factory:ready (#628); any other several
// factory:* labels keep the most advanced (failed > review > working > ready). factory:working is
// the routine's claim (#710): it ends once a factory-done arrived after it, or is stale once
// factory:working is 3 hours old (D7), and then goes to factory:review when the issue has an open
// PR from a `<n>-` branch, else to factory:failed; factory:review with no open `<n>-` PR goes to
// factory:failed when its newest closed one (of the newest 100 the gather reads) closed unmerged.
// The choice reads the labels as reconciled. Each move, and factory:working on what is fired (a PR
// run's issue is its PR branch's number), is one `LABELS` line and one entry of the `labels`
// output, which sweep.yml's `labels` job writes through factory-label.sh before the fire.
//
// What woke the sweep (D11, readWake) is logged and summarised, never acted on: every wake reads
// the board afresh, and the routine's factory-done is read from sweep.yml's own runs (done.json).
//
// done.json is sweep.yml's newest repository_dispatch runs, `[{ created_at }]`: the factory-done
// signals (the only repository_dispatch type it takes).
// Env: FACTORY_ENABLED, FACTORY_MAX_OPEN_PRS (vars, through env:), SWEEP_EVENT, SWEEP_ACTION,
// SWEEP_LABEL, SWEEP_ISSUE, SWEEP_RUN_WORKFLOW, SWEEP_RUN_TITLE (the event, through env:),
// SWEEP_DIR holding items, issues, pulls, closed, refs, reviews, done and conflicts .json (each an
// array) and commits/<n>.json for each PR sunny-factory[bot] opened (#781), GITHUB_OUTPUT (gets
// `issue=<n>`, `pr=<n>` and `head=<sha>`, each empty unless it is the one fired, `mode=` issue, revise or
// conflict (empty with neither), and `labels=<JSON>`, the label moves as `[{issue, to, why}]`, `to`
// null for none, with `since`, the run's claim, on a move that ends a run at factory:failed: the
// comments since then hold the stop reason factory-label.sh quotes), and `comments=<JSON>`, the
// entries of conflicts.json to comment on), GITHUB_STEP_SUMMARY (optional).
// Exit codes: 0 decided (fire or not), 2 could not run (a file missing or not an array): the
// step fails rather than guess, and nothing is written to GITHUB_OUTPUT.
// Tests: .github/scripts/tests/factory-sweep.test.mjs
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { isMain } from "./diff.mjs";
import { newestVerdict, wantsFixes } from "./factory-review.mjs";
import {
	classifyCommits,
	compareIssues,
	FACTORY_LABELS,
	HANDOFF_REVIEWERS,
	refusal,
} from "./factory-rules.mjs";

const DEFAULT_CAP = 4;
const BOT = "sunny-factory[bot]";
// The App's bot user, who authored and committed the retired workflow's commits (#715).
const BOT_EMAIL = "355564973+sunny-factory[bot]@users.noreply.github.com";
const REPO_URL = "https://api.github.com/repos/sssoto17/sunny-pastures";
// A routine run's claim goes stale after 3 hours (D7; admin, 28 Nov 2026, #710).
const STALE_MS = 3 * 60 * 60 * 1000;
// The gathered files, SWEEP_DIR/<name>.json.
const FILES = ["items", "issues", "pulls", "closed", "refs", "reviews", "done", "conflicts"];
// The factory:* states, least advanced first (#619): each label's name after `factory:`.
const STATES = FACTORY_LABELS.map((name) => name.slice(name.indexOf(":") + 1));
const [READY, WORKING, REVIEW, FAILED] = STATES;

/**
 * The sweep's decision:
 * `{ dispatch, fix, reason, open, lanes, cap, eligible, skipped, fixSkipped, moves, comments }`.
 * `dispatch` is an issue number or null; `fix` a PR run `{ pr, head, mode }` or null (at most one
 * of the two is set); `open` the factory's open PRs, counted against the cap, a stack once;
 * `lanes` the other
 * open PRs opened as sunny-factory[bot], not counted (#657); `moves` the label moves to write,
 * `{ issue, from, to, why }` with `to` a state or null (no factory:* label), plus `since` when it
 * ends a run at factory:failed; `comments` the stacks in conflict to comment on. `enabled` and
 * `maxOpenPrs` are the raw variables, `wake` readWake's answer, `now` the time in ms; the arrays are the gathered files (only read once the switch is on).
 */
export const decideSweep = ({ enabled, maxOpenPrs, now = Date.now(), ...data }) => {
	const none = {
		dispatch: null,
		fix: null,
		open: null,
		lanes: null,
		cap: null,
		eligible: [],
		skipped: [],
		fixSkipped: [],
		moves: [],
		comments: [],
	};
	if (enabled !== "true") {
		return { ...none, reason: `switch off: FACTORY_ENABLED is ${JSON.stringify(enabled ?? "")}` };
	}
	const { moves, states } = reconcile(data, { now });
	const base = { ...none, moves, comments: stacksToComment(data) };
	const cap = readCap(maxOpenPrs);
	if (cap === null) {
		const shown = JSON.stringify(maxOpenPrs);
		return {
			...base,
			reason: `FACTORY_MAX_OPEN_PRS ${shown} isn't a whole number: nothing dispatched`,
		};
	}
	const { open, lanes } = countOpen(data.pulls);
	// D16: a factory:working claim still live after the reconcile is the run.
	const held = [...states].find(([, s]) => s.to === WORKING);
	if (held) {
		const reason = `#${held[0]} is at ${label(WORKING)}: a routine run is live`;
		return { ...base, open, lanes, cap, reason };
	}
	const { fix, fixSkipped } = selectPrRun(data, states);
	const counted = { ...base, open, lanes, cap, fixSkipped };
	if (fix) {
		// routineRun fires only a PR whose issue it can claim: its branch's number, at factory:review.
		const n = branchIssue(data.pulls.find((p) => p.number === fix.pr)?.head?.ref);
		const why =
			fix.mode === "conflict" ? `conflict on PR #${fix.pr}` : `fix round on PR #${fix.pr}`;
		return { ...counted, fix, reason: prReason(fix), moves: claim(moves, states, n, why) };
	}
	if (open >= cap) {
		return { ...counted, reason: `open-PR cap reached: ${open} open factory PRs, cap ${cap}` };
	}
	const { eligible, skipped } = selectIssues(data, states);
	const first = eligible[0];
	if (!first) return { ...counted, skipped, reason: "no eligible issue" };
	const reason = `dispatch #${first.number} (${first.priority ?? "no Priority"})`;
	const working = claim(moves, states, first.number, "dispatched");
	return { ...counted, eligible, skipped, dispatch: first.number, reason, moves: working };
};

/**
 * The open PRs with the marks decideSweep reads (ADR-0012, section 6; #657, #710, #781): of each PR
 * sunny-factory[bot] opened, `commits[number]` holds every commit, every page, and factory-rules.mjs
 * classifyCommits reads them: `factory` when all are the factory's (`own`), `factory_authored` when
 * any is (`own` or `mixed`), and `head_date`, the head commit's committer date, on a `factory` PR
 * only. Lanes open their PRs as sunny-factory[bot] too (#336), with commits of their own: `lane`.
 * Any other PR gets neither mark. Throws on an App's PR with no commits list: never a guess.
 */
export function markPulls(pulls, commits) {
	return pulls.map((pr) => {
		if (pr.user?.login !== BOT)
			return { ...pr, factory: false, factory_authored: false, head_date: null };
		const list = commits[pr.number];
		if (!Array.isArray(list)) throw new Error(`PR #${pr.number}'s commits weren't read`);
		const kind = classifyCommits(list, { botEmail: BOT_EMAIL });
		const head = list.find((c) => c.sha === pr.head?.sha);
		const headDate = kind === "own" ? (head?.commit?.committer?.date ?? null) : null;
		return {
			...pr,
			factory: kind === "own",
			factory_authored: kind !== "lane",
			head_date: headDate,
		};
	});
}

// The App's open PRs: the factory PRs (`open`, counted against the cap), any factory commit (the
// Factory-Run trailer, or the retired workflow's bot user's; #710), a mixed one included (#657),
// and the lanes' (`lanes`), none. An issue has one PR or one stack, so its parts count once, by
// their branches' `<n>` (#1113).
function countOpen(pulls) {
	const app = pulls.filter((p) => p.user?.login === BOT);
	const made = app.filter((p) => p.factory_authored === true);
	const open = new Set(made.map((p) => branchIssue(p.head?.ref) ?? `PR #${p.number}`)).size;
	return { open, lanes: app.length - made.length };
}

// The moves with the dispatched issue set to factory:working, replacing any reconcile move of its.
function claim(moves, states, issue, why) {
	const from = states.get(issue)?.from ?? [];
	const rest = moves.filter((m) => m.issue !== issue);
	return [...rest, { issue, from, to: WORKING, why }];
}

// The `<n>` of a `<n>-<slug>` branch, or null.
function branchIssue(ref) {
	const m = /^([1-9][0-9]*)-/.exec(ref ?? "");
	return m ? Number(m[1]) : null;
}

/**
 * The reconcile (#619): the label moves that fix drift, and each labelled issue's state after them,
 * `states`: number → `{ from, to }` (`from` the factory:* states it carries, least advanced first;
 * `to` the one it keeps, or null).
 */
export function reconcile({ issues, pulls, closed, done = [] }, { now = Date.now() } = {}) {
	const observed = { done, now, pulls, closed };
	const moves = [];
	const states = new Map();
	for (const issue of issues.filter((i) => !i.pull_request)) {
		const from = STATES.filter((s) => issue.labels?.some((l) => l.name === label(s)));
		if (from.length === 0) continue;
		const kept = keptState(from);
		const several = from.length > 1 ? [severalWhy(kept)] : [];
		const { to, why, since } = settle(issue, kept, observed);
		states.set(issue.number, { from, to });
		if (from.length !== 1 || from[0] !== to) {
			const move = { issue: issue.number, from, to, why: [...several, ...why].join("; ") };
			moves.push(since ? { ...move, since } : move);
		}
	}
	return { moves, states };
}

// The one factory:* state an issue keeps of those it carries (least advanced first): the most
// advanced, except that exactly factory:ready beside factory:failed is a retry and keeps ready
// (admin, 23 Nov 2026, #628).
function keptState(from) {
	return isRetry(from) ? READY : from.at(-1);
}

function isRetry(from) {
	return from.length === 2 && from[0] === READY && from[1] === FAILED;
}

function severalWhy(kept) {
	const ready = label(READY);
	if (kept === READY) return `${ready} beside ${label(FAILED)}: a retry, kept ${ready}`;
	return `several factory:* labels: kept ${label(kept)}`;
}

// Where one issue's kept factory:* state should be, and why it moves: `{ to, why: [] }`, with
// `since`, the claim's time, when a run ended without a PR.
function settle(issue, kept, observed) {
	const { pulls, closed } = observed;
	const n = issue.number;
	if (issue.state !== "open") return { to: null, why: [`the issue is ${issue.state}`] };
	const ended = kept === WORKING && runEnded(issue, observed);
	if (ended) {
		const pr = openPull(pulls, n);
		if (pr) return { to: REVIEW, why: [`${ended}; PR #${pr.number} is open`] };
		return { to: FAILED, why: [ended], since: issue.working_since };
	}
	if (kept !== REVIEW || openPull(pulls, n)) return { to: kept, why: [] };
	// Only a closed PR it can see moves it: one past the newest 100 closed isn't read, so a merged
	// one there mustn't read as a failure.
	const last = newestClosed(closed, n);
	if (!last || last.merged_at) return { to: kept, why: [] };
	return { to: FAILED, why: [`PR #${last.number} closed unmerged`] };
}

// Why a factory:working issue's run is over, or null while it is live. The routine leaves no run
// GitHub lists (#710), so its claim is live until a factory-done arrived after it (`done`: the
// sweep runs repository_dispatch started, kept by GitHub even when a newer pending sweep replaced
// one; D16: one run at a time, so it was this run's), or the claim is 3 hours old (D7); the hourly
// schedule makes sure that is read at least once an hour. A claim whose time wasn't read is held
// live.
function runEnded(issue, { done, now }) {
	const since = Date.parse(issue.working_since ?? "");
	if (Number.isNaN(since)) return null;
	const after = done.find((d) => Date.parse(d.created_at ?? "") > since);
	if (after) return `the routine run ended (factory-done at ${after.created_at})`;
	if (now - since < STALE_MS) return null;
	return `stale: ${label(WORKING)} since ${issue.working_since}, over 3 h`;
}

function openPull(pulls, n) {
	return pulls.find((p) => p.head?.ref?.startsWith(`${n}-`)) ?? null;
}

// The newest (highest-numbered) closed PR from a `<n>-` branch, or null.
function newestClosed(closed, n) {
	const mine = closed.filter((p) => p.head?.ref?.startsWith(`${n}-`));
	return mine.reduce((a, b) => (a && a.number > b.number ? a : b), null);
}

// The stacks in conflict no factory run fixes: a part of theirs isn't the factory's. A stack with a
// part the pulls list no longer holds has changed since it was read, so the next sweep judges it.
function stacksToComment({ conflicts = [], pulls }) {
	return conflicts.filter((c) => {
		const parts = c.parts.map((n) => pulls.find((p) => p.number === n));
		return parts.every(Boolean) && !parts.every((p) => p.factory === true);
	});
}

// The first PR run, conflicts before revisions (D11), each by number: `fix` is
// `{ pr, head, mode }`, with the PRs skipped on the way and why. A conflict with changes
// requested is one revise run (D12), so in a stack the part sent back goes before the one in
// conflict.
function selectPrRun(data, states) {
	const fixSkipped = [];
	// `factory`: every commit is the factory's (the gather). Lanes open PRs as the App too.
	const own = data.pulls.filter((p) => p.user?.login === BOT && p.factory === true && p.head?.sha);
	const runs = own.flatMap((pr) => {
		const parts = stackOf(pr, data.pulls);
		const inStack = parts.length > 1;
		const conflict = inStack
			? (data.conflicts ?? []).find((c) => c.parts.includes(pr.number))?.pr
			: pr.mergeable === false && pr.number;
		const asked = prMode(pr, data.reviews, conflict === pr.number);
		const first = inStack ? Math.min(...parts.map((p) => p.number)) : pr.number;
		return asked ? [{ pr, parts, asked, first, conflicted: Boolean(conflict) }] : [];
	});
	runs.sort(
		(a, b) =>
			Number(b.conflicted) - Number(a.conflicted) ||
			a.first - b.first ||
			Number(a.asked.mode === "conflict") - Number(b.asked.mode === "conflict") ||
			a.pr.number - b.pr.number,
	);
	for (const { pr, parts, asked } of runs) {
		const why = stackHold(parts);
		const run = why ? { why } : routineRun(pr, asked, data, states);
		if (run.why) fixSkipped.push({ pr: pr.number, why: run.why });
		else return { fix: run.fix, fixSkipped };
	}
	return { fix: null, fixSkipped };
}

// The open PRs of a PR's issue, itself included: more than one is a stack (#1113).
function stackOf(pr, pulls) {
	const n = branchIssue(pr.head.ref);
	return pulls.filter((p) => p.user?.login === BOT && n && branchIssue(p.head?.ref) === n);
}

// Why no run may take this part of a stack, or null (a lone PR is never held here).
function stackHold(parts) {
	if (parts.length < 2) return null;
	const other = parts.find((p) => p.factory !== true);
	return other
		? `its stack's part PR #${other.number} has commits that aren't the factory's`
		: null;
}

// The run a PR asks for, `{ mode, at }`, or null: revise when the newest verdict on the head asks
// for fixes (`at`, when it was given), conflict when the PR is `inConflict`. The
// admin's verdict counts beside the reviewer's (#711: the admin's Request
// changes wakes the sweep through review-handoff.yml).
function prMode(pr, reviews, inConflict) {
	const review = newestVerdict(
		reviews.filter((r) => r.pr === pr.number),
		HANDOFF_REVIEWERS,
	);
	if (review?.commit_id === pr.head.sha && wantsFixes(review)) {
		return { mode: "revise", at: review.submitted_at };
	}
	return inConflict ? { mode: "conflict" } : null;
}

// A PR run under the routine, which leaves no GitHub run to count (#710): the sweep's own claim
// (factory:working on the PR's issue) is the record, so a run it can't claim never fires, and a
// claim made since the head was pushed means a run already had this head: never twice on one head.
// The rounds limit is the routine's, counted in its plan comment (D7, #711).
// A stack's run on one part leaves the parts below at their heads, so there a verdict given after
// the claim is new too (#1113). A conflict run is the whole stack's, so there the newest head of any
// part counts.
function routineRun(pr, { mode, at }, { issues, pulls }, states) {
	const head = pr.head.sha;
	const n = branchIssue(pr.head.ref);
	// factory:review only: a working one is held above, and the gather reads no claim time for
	// ready or failed, so the guard below couldn't see a run already had this head.
	if (!n || states.get(n)?.to !== REVIEW) {
		return { why: `its branch names no open issue at ${label(REVIEW)} to claim` };
	}
	const parts = stackOf(pr, pulls);
	const stacked = parts.length > 1;
	const moved = mode === "conflict" ? parts : [pr];
	const pushed = Math.max(...moved.map((p) => Date.parse(p.head_date ?? "")));
	if (Number.isNaN(pushed)) return { why: "its head's date wasn't read" };
	const asked = stacked ? Math.max(pushed, Date.parse(at ?? "") || 0) : pushed;
	const since = issues.find((i) => i.number === n && !i.pull_request)?.working_since;
	// The sweep reads no comments, so the line names where a stopped run's reason is rather than
	// quoting it: `finish.sh stop --pr` posts it on the PR (#820; ADR-0012, section 5).
	if (since && Date.parse(since) >= asked) {
		const stop = `its stop, if it recorded one, is PR #${pr.number}'s newest \`FACTORY stopped\` comment`;
		return {
			why: `a run was claimed on #${n} at ${since}, after its head ${short(head)}${stacked ? " and its verdict" : ""}; ${stop}`,
		};
	}
	return { fix: { pr: pr.number, head, mode } };
}

function prReason({ pr, head, mode }) {
	if (mode === "conflict") return `conflict on PR #${pr} at ${short(head)}`;
	return `revise PR #${pr} at ${short(head)}`;
}

function short(sha) {
	return sha.slice(0, 7);
}

// null when the value isn't a whole number; unset or empty is the default.
function readCap(value) {
	if (value === undefined || value === null || value === "") return DEFAULT_CAP;
	return /^\d{1,4}$/.test(value) ? Number(value) : null;
}

function selectIssues(data, states) {
	const board = data.items.filter((i) => i.repository_url === REPO_URL);
	const place = new Map(
		board.map((it, i) => [
			it.number,
			{ i, priority: it.priority ?? null, week: it.week ?? null, size: it.size ?? null },
		]),
	);
	const ready = data.issues.filter(
		(i) => i.state === "open" && !i.pull_request && states.get(i.number)?.to === READY,
	);
	const eligible = [];
	const skipped = [];
	for (const issue of ready) {
		const why = refusal(issue, data);
		const { priority = null, week = null, size = null } = place.get(issue.number) ?? {};
		if (why) skipped.push({ number: issue.number, why });
		else eligible.push({ number: issue.number, priority, week, size });
	}
	const order = (e) => place.get(e.number)?.i ?? Infinity;
	eligible.sort((a, b) => compareIssues(a, b) || order(a) - order(b) || a.number - b.number);
	skipped.sort((a, b) => a.number - b.number);
	return { eligible, skipped };
}

// The factory:* label of a state (FACTORY_LABELS).
function label(state) {
	return FACTORY_LABELS[STATES.indexOf(state)];
}

function readArray(dir, name) {
	const value = JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
	if (!Array.isArray(value)) throw new Error(`${name}.json isn't an array`);
	return value;
}

// commits/<n>.json of each PR sunny-factory[bot] opened, by number.
function readCommits(dir, pulls) {
	const app = pulls.filter((p) => p.user?.login === BOT);
	return Object.fromEntries(
		app.map((p) => [p.number, readArray(join(dir, "commits"), `${p.number}`)]),
	);
}

function summarise(d, enabled) {
	const lines = ["### Factory sweep", "", `- Switch: ${enabled === "true" ? "on" : "off"}`];
	if (d.wake && d.wake.event !== "other") lines.push(`- Woken by: ${wakeLine(d.wake)}`);
	if (d.cap !== null) {
		lines.push(`- Open factory PRs: ${d.open} of ${d.cap}`);
		lines.push(`- Open lane PRs, not counted against the cap: ${d.lanes}`);
	}
	lines.push("", "Eligible, in order:", "");
	if (d.eligible.length === 0) lines.push("- none (or not read)");
	d.eligible.forEach((e, i) =>
		lines.push(`${i + 1}. #${e.number} (${e.priority ?? "no Priority"})`),
	);
	if (d.skipped.length)
		lines.push("", "Skipped:", "", ...d.skipped.map((s) => `- #${s.number}: ${s.why}`));
	if (d.fixSkipped.length) {
		lines.push("", "PR runs skipped:", "", ...d.fixSkipped.map((s) => `- PR #${s.pr}: ${s.why}`));
	}
	if (d.comments.length) {
		const stacks = d.comments.map((c) => `- stack #${c.stack}: the conflict starts in PR #${c.pr}`);
		lines.push("", "Stacks in conflict that no factory run fixes:", "", ...stacks);
	}
	if (d.moves.length) lines.push("", "Labels:", "", ...d.moves.map((m) => `- ${labelLine(m)}`));
	const chosen = d.fix ? `a ${d.reason}` : d.dispatch ? `#${d.dispatch}` : null;
	lines.push(
		"",
		chosen ? `Chosen: ${chosen} (the fire job sends it)` : `Fired: none (${d.reason})`,
		"",
	);
	return lines.join("\n");
}

// The one log line: what was chosen or why nothing, the counts, and the fix rounds skipped.
function sweepLine(d) {
	const counts =
		d.cap === null ? "" : ` factory=${d.open} cap=${d.cap} lanes=${d.lanes} (not counted)`;
	const fixSkipped = d.fixSkipped.map((s) => `; skipped PR #${s.pr}: ${s.why}`).join("");
	const chosen = d.dispatch || d.fix ? d.reason : `none: ${d.reason}`;
	const woken = d.wake && d.wake.event !== "other" ? `; woken by ${wakeLine(d.wake)}` : "";
	return `SWEEP ${chosen}${counts}${fixSkipped}${woken}`;
}

/**
 * What woke the sweep (D11, #710), from the env sweep.yml's decide step hands it, every value
 * through env:: `{ event, pr, issue }`, `event` one of schedule, factory-ready, push, factory-done,
 * review, dispatch or other. A wake is never an instruction: the sweep reads the board
 * afresh whatever woke it, so the choice is the same whatever woke it.
 * The review hand-off's PR number is its run's title, `review-handoff #<N>`, the
 * review-handoff.yml run that a changes-requested review started; another shape is `other`.
 */
export function readWake(env) {
	const none = { event: "other", pr: null, issue: null };
	const plain = { schedule: "schedule", push: "push", workflow_dispatch: "dispatch" };
	const event = env.SWEEP_EVENT ?? "";
	if (Object.hasOwn(plain, event)) return { ...none, event: plain[event] };
	if (event === "repository_dispatch" && env.SWEEP_ACTION === "factory-done") {
		return { ...none, event: "factory-done" };
	}
	if (event === "issues" && env.SWEEP_LABEL === label(READY)) {
		return { ...none, event: "factory-ready", issue: whole(env.SWEEP_ISSUE) };
	}
	if (event !== "workflow_run") return none;
	const handOff = /^review-handoff #([1-9][0-9]{0,6})$/.exec(env.SWEEP_RUN_TITLE ?? "");
	if (env.SWEEP_RUN_WORKFLOW === "review-handoff" && handOff) {
		return { ...none, event: "review", pr: Number(handOff[1]) };
	}
	return none;
}

function whole(value) {
	return /^[1-9][0-9]{0,6}$/.test(value ?? "") ? Number(value) : null;
}

function wakeLine({ event, pr, issue }) {
	const lines = {
		schedule: "the hourly schedule",
		"factory-ready": `${label(READY)} on #${issue}`,
		push: "a push to main",
		"factory-done": "the routine's factory-done",
		review: `changes requested on PR #${pr} (the review hand-off)`,
		dispatch: "the admin's dispatch",
	};
	return lines[event];
}

// One label move as the log and the summary show it: `#<n> <from> -> <to> (<why>)`.
function labelLine({ issue, from, to, why }) {
	const was = from.length ? from.map(label).join(", ") : "none";
	return `#${issue} ${was} -> ${to ? label(to) : "none"} (${why})`;
}

const main = () => {
	const env = process.env;
	const enabled = env.FACTORY_ENABLED ?? "";
	const dir = env.SWEEP_DIR ?? "";
	const read = (name) => (enabled === "true" ? readArray(dir, name) : null);
	const files = Object.fromEntries(FILES.map((name) => [name, read(name)]));
	if (files.pulls) files.pulls = markPulls(files.pulls, readCommits(dir, files.pulls));
	const wake = readWake(env);
	const d = {
		...decideSweep({
			enabled,
			maxOpenPrs: env.FACTORY_MAX_OPEN_PRS,
			wake,
			now: Date.now(),
			...files,
		}),
		wake,
	};
	for (const m of d.moves) console.log(`LABELS ${labelLine(m)}`);
	for (const c of d.comments) {
		console.log(`STACK #${c.stack} in conflict from PR #${c.pr}, not the factory's: a comment`);
	}
	console.log(sweepLine(d));
	if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summarise(d, enabled));
	appendFileSync(env.GITHUB_OUTPUT ?? "/dev/stdout", outputs(d));
};

// What the labels and fire jobs read: at most one of the issue and the PR run is set,
// the mode the fire sends (issue, revise or conflict; empty with neither), and the label moves and
// the stacks to comment on, each as one line of JSON.
function outputs({ dispatch, fix, moves, comments }) {
	const labels = JSON.stringify(
		moves.map(({ issue, from, to, why, since }) => ({
			issue,
			from: from.join(" "),
			to,
			why,
			since,
		})),
	);
	const mode = fix?.mode ?? (dispatch ? "issue" : "");
	const pr = fix?.pr ?? "";
	return `issue=${dispatch ?? ""}\npr=${pr}\nhead=${fix?.head ?? ""}\nmode=${mode}\nlabels=${labels}\ncomments=${JSON.stringify(comments)}\n`;
}

if (isMain(import.meta.url)) {
	try {
		main();
	} catch (e) {
		console.error(`factory-sweep: cannot run: ${e?.message ?? e}`);
		process.exitCode = 2;
	}
}
