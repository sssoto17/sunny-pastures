#!/usr/bin/env node
// stack-merge.mjs: merges a native stack into main once every open part may merge (#1381; ADR-0002,
// area 2, "Stacks"). stack-merge.yml runs it in three jobs, each with only the token it needs:
//
//   decide  reads every open stack on main with the run's read-only token, logs one STACK line for
//           each, and writes `ready`, the stacks to merge, `[{ stack, pr, sha, parts }]`, to
//           $GITHUB_OUTPUT. It writes nothing to GitHub.
//   merge   takes $READY, asks GitHub to merge each stack from its top open part, pinned to the head
//           `decide` read, waits for the answer, and writes `merged`, the parts that merged. Its
//           token is the reviewer App's.
//   close   takes $MERGED and closes the issues those parts close that GitHub left open: after an
//           App's merge it can leave them (#746), and merge-closes.yml covers PRs based on main.
//
// GitHub has the last word. `PUT pulls/<n>/merge-async` is the one API that merges a stack: the part
// named and every open part below it, all or nothing, with the rulesets applied when it runs
// (docs.github.com/rest/pulls/pulls#merge-a-pull-request-asynchronously). `bypass_rules` is never
// sent. `decide` asks for more than the rulesets do where they can't tell:
// - a skipped required check passes a ruleset (#264), so each one needs a real success on the head,
//   but for ONCE_PER_STACK on a lower part, which ci.yml runs on the top part alone;
// - for that, the top part's head must contain each lower part's head;
// - the approval must be on the part's current head.
// Whatever it can't read, or can't tell, is a reason to leave the stack alone.
//
// Usage: node .github/scripts/stack-merge.mjs decide|merge|close
// Env: GITHUB_REPOSITORY, GITHUB_TOKEN, GITHUB_OUTPUT (decide, merge), STACK_MERGE (`false` switches
// decide off), READY (merge), MERGED (close), GITHUB_API_URL.
// Exit codes: 0 done, 1 a merge or a close failed (the log says which), 2 could not run.
// It prints no text a PR wrote: numbers, SHAs, check names from the ruleset and GitHub's messages.
// Tests: .github/scripts/tests/stack-merge.test.mjs.
import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

import { ADMIN, CannotRun, isMain } from "./diff.mjs";
import { closingIssues } from "./pr-body-guard.mjs";

const TRUNK = "main";
const HOLD = "review:admin";
const REVIEWER = "sunny-reviewer[bot]";
// The checks ci.yml runs once per stack, on its top part (its jobs that read `ci / stack`).
export const ONCE_PER_STACK = ["ci / typecheck", "ci / lint", "ci / test"];
const API_VERSION = "2026-03-10"; // the first with merge-async
const POLL_MS = 3000;
const POLLS = 100; // five minutes for one stack
const SETTLE_MS = 30_000; // GitHub's own closes can land just after the merge, as in merge-closes.yml

/**
 * Whether a stack may merge: `{ ready, why }`. `parts` are its parts, bottom to top, as GET stacks
 * lists them; an open one also carries `pull` (GET pulls/<n>), `reviews`, `runs` (the head's check
 * runs), `statuses` (its latest commit statuses) and `inTop` (the top open part's head contains its
 * head). `required` holds the check names main's rulesets require.
 */
export const judgeStack = ({ parts, required }) => {
	const no = (why) => ({ ready: false, why });
	const open = parts.filter((p) => p.state === "open");
	if (open.length === 0) return no("no open part");
	if (required.length === 0) return no("main's rulesets list no required check");

	const firstOpen = parts.indexOf(open[0]);
	const closed = parts.find((p, i) => p.state !== "open" && (i > firstOpen || !p.merged_at));
	if (closed)
		return no(`#${closed.number} is ${closed.merged_at ? "merged" : "closed"} out of order`);

	for (const part of open) {
		const why = partHeld(part, required, part === open.at(-1));
		if (why) return no(`#${part.number} ${why}`);
	}
	return { ready: true, why: `ready parts: ${open.length}` };
};

/** Why an open part holds its stack, or null. */
function partHeld({ head, pull, reviews, runs, statuses, inTop }, required, isTop) {
	if (pull.state !== "open") return "is no longer open";
	if (pull.head.sha !== head.sha) return "has a newer head than its stack lists";
	if (pull.draft) return "is a draft";
	if (pull.labels.some((l) => l.name === HOLD)) return `waits for the admin (${HOLD})`;
	if (pull.mergeable === false) return "is in conflict with its base";

	const verdict = reviewHeld(reviews, head.sha);
	if (verdict) return verdict;
	if (!inTop) return "has a head the top part doesn't contain: scripts/stack.sh update";

	for (const name of required) {
		const why = checkHeld(name, runs, statuses, !isTop && ONCE_PER_STACK.includes(name));
		if (why) return `${why}: ${name}`;
	}
	return null;
}

// Each reviewer's latest verdict, as GitHub counts them: a comment changes nothing. The reviewer's
// or the admin's approval on this head is needed, and nobody's request for changes may stand.
function reviewHeld(reviews, sha) {
	const latest = new Map();
	for (const r of reviews)
		if (["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(r.state))
			latest.set(r.user?.login, r);
	const verdicts = [...latest.values()];
	if (verdicts.some((r) => r.state === "CHANGES_REQUESTED")) return "has changes requested";

	const approved = verdicts.some(
		(r) =>
			r.state === "APPROVED" && r.commit_id === sha && [REVIEWER, ADMIN].includes(r.user?.login),
	);
	return approved ? null : `isn't approved on ${sha.slice(0, 7)}`;
}

// A ruleset counts every run of a required check, so one that failed or was cancelled holds the part
// even beside a passing twin (#483). A commit status of the same name counts as a run.
function checkHeld(name, runs, statuses, maySkip) {
	const results = [
		...runs
			.filter((r) => r.name === name)
			.map((r) => (r.status === "completed" ? r.conclusion : "pending")),
		...statuses.filter((s) => s.context === name).map((s) => s.state),
	];
	if (results.some((r) => !["success", "skipped", "neutral", "pending"].includes(r)))
		return "failed a required check";
	if (results.includes("pending")) return "waits for a required check";
	if (results.includes("success")) return null;
	return maySkip && results.includes("skipped") ? null : "has no passing run of a required check";
}

/**
 * Reads each open stack on main and judges it: `[{ stack, ready, why, pr, sha, parts }]`, `pr` and
 * `sha` its top open part, `parts` the open parts' numbers. A stack that can't be read isn't ready.
 */
export const decide = async ({ get, all }) => {
	const rules = await all(`rules/branches/${TRUNK}`);
	const required = rules
		.filter((r) => r.type === "required_status_checks")
		.flatMap((r) => r.parameters.required_status_checks.map((c) => c.context));
	const stacks = (await all("stacks")).filter((s) => s.open && s.base.ref === TRUNK);

	const judged = [];
	for (const s of stacks) {
		const open = s.pull_requests.filter((p) => p.state === "open");
		const top = open.at(-1);
		const about = {
			stack: s.number,
			pr: top?.number,
			sha: top?.head.sha,
			parts: open.map((p) => p.number),
		};
		try {
			const parts = await Promise.all(
				s.pull_requests.map((p) => (p.state === "open" ? readPart(p, top, { get, all }) : p)),
			);
			judged.push({ ...about, ...judgeStack({ parts, required }) });
		} catch (e) {
			if (!(e instanceof CannotRun)) throw e;
			judged.push({ ...about, ready: false, why: `can't be read: ${e.message}` });
		}
	}
	return judged;
};

async function readPart(part, top, { get, all }) {
	const { number, head } = part;
	const [pull, reviews, runs, statuses, compared] = await Promise.all([
		get(`pulls/${number}`),
		all(`pulls/${number}/reviews`),
		all(`commits/${head.sha}/check-runs`, "check_runs"),
		all(`commits/${head.sha}/status`, "statuses"),
		number === top.number ? { status: "identical" } : get(`compare/${head.sha}...${top.head.sha}`),
	]);
	const inTop = compared.status === "ahead" || compared.status === "identical";
	return { ...part, pull, reviews, runs, statuses, inTop };
}

/**
 * Merges one stack from its top open part and waits for GitHub's answer: `{ merged, message }`.
 * `send(method, path, body)` answers `{ status, body }`, whatever the HTTP status.
 */
export const mergeStack = async ({ pr, sha }, { send, sleep = delay }) => {
	const path = `pulls/${pr}/merge-async`;
	const asked = await send("PUT", path, {
		sha,
		merge_method: "squash",
		merge_action: "direct_merge",
	});
	let result = asked.body;
	if (result?.status === "merged") return { merged: true, message: "already merged" };

	// 409: a merge of this PR is already pending. It is waited for only when it is this one, never
	// one someone asked to bypass the rules or on another head.
	const theirs = result?.details;
	const same = theirs?.expected_head_sha === sha && theirs.bypass_rules !== true;
	if (asked.status !== 202 && !(asked.status === 409 && same))
		return { merged: false, message: `GitHub answered ${asked.status}: ${messageOf(result)}` };

	const { uuid } = result.details;
	for (let i = 0; i < POLLS && result?.status === "pending"; i++) {
		await sleep(POLL_MS);
		const polled = await send("GET", `${path}/${uuid}`);
		if (polled.status === 200) result = polled.body;
		else if (polled.status < 500)
			return { merged: false, message: `the result can't be read: ${polled.status}` };
	}
	return { merged: result.status === "merged", message: messageOf(result) };
};

function messageOf(result) {
	return String(result?.details?.message ?? result?.message ?? "no message").replace(/\s+/g, " ");
}

/** Closes each open issue a merged part's body closes, as completed: the numbers it closed. */
export const closeIssues = async (prs, { get, write, repo }) => {
	const closed = [];
	for (const pr of prs) {
		const pull = await get(`pulls/${pr}`);
		if (!pull.merged) continue;
		for (const n of closingIssues(pull.body ?? "", repo)) {
			const issue = await get(`issues/${n}`);
			if (issue.pull_request || issue.state !== "open") continue;
			await write("PATCH", `issues/${n}`, { state: "closed", state_reason: "completed" });
			await write("POST", `issues/${n}/comments`, {
				body: `Closed by the merge of #${pr}, in a stack: GitHub left it open (#1381).`,
			});
			closed.push(n);
		}
	}
	return closed;
};

const client = (repo, token) => {
	const base = `${process.env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${repo}/`;
	const send = async (method, path, body) => {
		const res = await globalThis.fetch(base + path, {
			method,
			headers: {
				accept: "application/vnd.github+json",
				"x-github-api-version": API_VERSION,
				authorization: `Bearer ${token}`,
			},
			...(body && { body: JSON.stringify(body) }),
		});
		const isJson = res.headers.get("content-type")?.includes("json");
		return { status: res.status, body: isJson ? await res.json() : null };
	};
	const write = async (method, path, body) => {
		const res = await send(method, path, body);
		if (res.status >= 300) throw new CannotRun(`${method} ${path} answered ${res.status}`);
		return res.body;
	};
	const get = (path) => write("GET", path);
	// Every page of a list; `key` names the array in an object answer.
	const all = async (path, key) => {
		const items = [];
		for (let page = 1; ; page++) {
			const answer = await get(`${path}?per_page=100&page=${page}`);
			const batch = key ? answer[key] : answer;
			items.push(...batch);
			if (batch.length < 100) return items;
		}
	};
	return { send, write, get, all };
};

const output = (name, value) =>
	appendFileSync(process.env.GITHUB_OUTPUT ?? "/dev/stdout", `${name}=${JSON.stringify(value)}\n`);

const handOff = (name, valid) => {
	let list;
	try {
		list = JSON.parse(process.env[name] ?? "");
	} catch {
		list = null;
	}
	if (!Array.isArray(list) || !list.every(valid))
		throw new CannotRun(`$${name} isn't the list expected`);
	return list;
};
const isNumber = (n) => Number.isSafeInteger(n) && n > 0;

const commands = {
	decide: async (api) => {
		if (process.env.STACK_MERGE === "false") {
			console.log("STACK none: STACK_MERGE is false");
			output("ready", []);
			return 0;
		}
		const judged = await decide(api);
		if (judged.length === 0) console.log("STACK none: no open stack on main");
		for (const s of judged)
			console.log(`STACK #${s.stack} ${s.ready ? "ready" : "waits"}: ${s.why}`);
		const ready = judged.filter((s) => s.ready);
		output(
			"ready",
			ready.map(({ stack, pr, sha, parts }) => ({ stack, pr, sha, parts })),
		);
		return 0;
	},
	merge: async (api) => {
		const ready = handOff(
			"READY",
			(s) => isNumber(s?.pr) && /^[0-9a-f]{40}$/.test(s.sha) && s.parts?.every(isNumber),
		);
		const merged = [];
		let failed = 0;
		for (const s of ready) {
			// A lost answer fails this stack alone, so the issues of one merged before it still close.
			const r = await mergeStack(s, api).catch((e) => ({
				merged: false,
				message: `no answer: ${e?.message ?? e}`,
			}));
			if (r.merged) merged.push(...s.parts);
			else failed = 1;
			console.log(
				r.merged
					? `STACK #${s.stack} merged: ${s.parts.map((n) => `#${n}`).join(" ")}`
					: `::error title=stack-merge::stack #${s.stack} didn't merge: ${r.message}`,
			);
		}
		output("merged", merged);
		return failed;
	},
	close: async (api, repo) => {
		const prs = handOff("MERGED", isNumber);
		await delay(SETTLE_MS);
		const closed = await closeIssues(prs, { ...api, repo });
		console.log(`STACK closed: ${closed.map((n) => `#${n}`).join(" ") || "nothing left open"}`);
		return 0;
	},
};

if (isMain(import.meta.url)) {
	try {
		const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = process.env;
		const command = commands[process.argv[2]];
		if (!command || !repo || !token)
			throw new CannotRun(
				"usage: stack-merge.mjs decide|merge|close, with GITHUB_REPOSITORY and GITHUB_TOKEN",
			);
		process.exitCode = await command(client(repo, token), repo);
	} catch (e) {
		console.error(
			`stack-merge: cannot run: ${e instanceof CannotRun ? e.message : (e?.stack ?? e)}`,
		);
		process.exitCode = 2;
	}
}
