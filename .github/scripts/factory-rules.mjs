#!/usr/bin/env node
// factory-rules.mjs: the factory's rules in one place (#780; ADR-0012, section 8): the labels,
// eligibility, the dispatch order, the Factory-Run trailer grammar and whose reviews hand a PR back. Pure, no I/O outside the CLI.
// What it can't own (finish.sh's trailer check, other factory:<x> literals) contract tests hold to it.
// CLI: `labels` prints FACTORY_LABELS, one per line, in order; `trailer` reads a commit message on
// stdin and prints its trailer's `<mode> <N>` (exit 0), or nothing (exit 1) when it has none, for
// finish.test.sh (#781). Exit 2 on an unknown command.
// Tests: .github/scripts/tests/factory-rules.test.mjs
import { readFileSync } from "node:fs";

import { isMain } from "./diff.mjs";

/** The factory:* labels, least advanced first: ready, working, review, failed (#619). */
export const FACTORY_LABELS = Object.freeze([
	"factory:ready",
	"factory:working",
	"factory:review",
	"factory:failed",
]);

/**
 * Whose Request changes sends a factory PR back for a revise run (D11; #711): the CI reviewer and
 * the admin, no one else (the repo is public). review-handoff.yml, the sweep's gather and
 * scripts/factory/revise-findings.sh each name them too; the contract tests hold those copies here.
 */
export const HANDOFF_REVIEWERS = Object.freeze(["sunny-reviewer[bot]", "sssoto17"]);

/** The modes a `Factory-Run: <mode> <N>` trailer may name (ADR-0012, section 6). */
export const TRAILER_MODES = Object.freeze(["issue", "revise", "conflict"]);

// On a line of its own, N from 1 to 9999999.
const TRAILER = new RegExp(
	`(?:^|\\n)Factory-Run: (${TRAILER_MODES.join("|")}) ([1-9][0-9]{0,6})(?:\\n|$)`,
);
const TRUSTED = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const PRIORITIES = ["P0", "P1", "P2", "P3"];
const SIZES = ["S", "M", "L"];
// The eligibility checks, in the order the sweep reports them: each gives a reason or null (#619).
const ELIGIBILITY = [
	({ author_association: who }) =>
		TRUSTED.has(who) ? null : `opened by a ${who}, not the owner or a collaborator`,
	({ labels = [] }) => {
		const label = labels.find((l) => l.name.startsWith("blocked:"));
		return label ? `carries ${label.name}` : null;
	},
	({ blocked_by: open }) => {
		if (!Array.isArray(open)) return "its blockers weren't read";
		return open.length ? `blocked by ${open.map((b) => `#${b}`).join(", ")}` : null;
	},
	({ number: n }, { pulls }) => {
		const pr = pulls.find((p) => p.head?.ref?.startsWith(`${n}-`));
		return pr ? `has PR #${pr.number} from a ${n}- branch` : null;
	},
	({ number: n }, { refs }) => {
		const branch = refs.map((r) => r.ref ?? "").find((r) => r.startsWith(`refs/heads/${n}-`));
		return branch ? `has the branch ${branch.slice("refs/heads/".length)}` : null;
	},
];

/** The commit message's Factory-Run trailer as `{ mode, issue }`, or null when it has none. */
export function readTrailer(message) {
	const m = TRAILER.exec(message ?? "");
	return m ? { mode: m[1], issue: Number(m[2]) } : null;
}

/**
 * Why the sweep skips a factory:ready issue, or null when it is eligible (#619). `issue` is the REST
 * issue with `blocked_by` (open native blockers, numbers; anything else reads as unread); `pulls` the
 * open PRs, `refs` the branch refs.
 */
export function refusal(issue, data) {
	for (const check of ELIGIBILITY) {
		const reason = check(issue, data);
		if (reason) return reason;
	}
	return null;
}

/**
 * The dispatch order (D9, #710) as a sort comparator over `{ priority, week, size }`: Priority (P0
 * first), then Week ("Wk <n>", earliest first), then Size (S, M, L), each unset last. Returns 0 when
 * all three match, so the caller adds its own tiebreakers (the sweep's board order, then number).
 */
export function compareIssues(a, b) {
	return (
		rank(PRIORITIES, a.priority) - rank(PRIORITIES, b.priority) ||
		weekRank(a.week) - weekRank(b.week) ||
		rank(SIZES, a.size) - rank(SIZES, b.size)
	);
}

/**
 * Whose a PR's commits are, every page of them in one list (ADR-0012, section 6; #657, #710): `own`
 * when each carries the trailer or was authored and committed by the bot user (`botEmail`), `mixed`
 * when some carry the trailer or were authored by the bot user, `lane` otherwise (no commits too).
 */
export function classifyCommits(commits, { botEmail }) {
	// An unset email would match a commit with no author email as the bot's (#781).
	if (typeof botEmail !== "string" || botEmail === "") {
		throw new TypeError("classifyCommits: botEmail must be a non-empty string");
	}
	const marked = (c) => readTrailer(c.commit?.message) !== null;
	const byBot = (c) => c.commit?.author?.email === botEmail;
	const own = (c) => marked(c) || (byBot(c) && c.commit?.committer?.email === botEmail);
	if (commits.length > 0 && commits.every(own)) return "own";
	return commits.some((c) => marked(c) || byBot(c)) ? "mixed" : "lane";
}

function rank(order, value) {
	const i = order.indexOf(value);
	return i === -1 ? order.length : i;
}

// The Week iteration's number ("Wk 6" is 6); unset or another title last (D9).
function weekRank(week) {
	const m = /^Wk ([0-9]{1,3})$/.exec(week ?? "");
	return m ? Number(m[1]) : Infinity;
}

function main(args) {
	if (args.length === 1 && args[0] === "labels") {
		console.log(FACTORY_LABELS.join("\n"));
		return 0;
	}
	if (args.length === 1 && args[0] === "trailer") {
		const trailer = readTrailer(readFileSync(0, "utf8"));
		if (trailer) console.log(`${trailer.mode} ${trailer.issue}`);
		return trailer ? 0 : 1;
	}
	console.error("usage: node .github/scripts/factory-rules.mjs labels|trailer");
	return 2;
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
