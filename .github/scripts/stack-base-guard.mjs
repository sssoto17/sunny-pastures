#!/usr/bin/env node
// stack-base-guard.mjs: `guard / stack-base` (#264). Related PRs are always a native stack, never
// hand-chained bases (admin, 16 Nov 2026; CONSTRAINTS.md, "Split size"). So a PR whose base isn't
// the default branch fails unless GitHub has it in a stack.
//
// A PR's stack comes only from the stacks API (`stackOf`, below): GET pulls/<n> stopped serving
// `stack` on 14 Dec 2026 (#1167), and the event can't be trusted to carry it either. The field is
// never read, so GitHub serving it again changes nothing. scripts/stack.sh opens the PRs first and
// links them as a stack after, so the run for `opened` can start before the stack exists: it asks
// again (the job's read-only token), every 10 s for up to 6 tries, before it fails.
//
// With --top it is ci.yml's `ci / stack` job instead: it writes `top=true|false` to $GITHUB_OUTPUT,
// false only for a lower part of a stack, so typecheck, lint and test run once per stack (#264).
//
// With --stack-of <owner/repo> <n> it is the one stack reader the shell scripts share (#1167):
// review-gate.sh, post-review.sh, open-pr.sh and scripts/stack.sh. It prints the stack as JSON, or
// null, reading through `gh api`. The helper lives here, not in a module of its own, because
// ci.yml and pr-body.yml copy only this file and diff.mjs from main before they run it.
//
// The release gate (ADR-0002, "Release gate", D1, D7.2 and D8; #984): a PR into `release` is never a
// stacked part. The guard passes it when its head is this repository's `main` (the release PR) or a
// lane branch `<N>-<slug>` (a cherry-pick fix during a playtest), without asking GitHub; any other
// head fails as a hand-chained PR unless it is a native stack part. With --top it is always the
// top, so every job runs on it.
//
// Usage: node .github/scripts/stack-base-guard.mjs [--top]   (reads $GITHUB_EVENT_PATH)
//        node .github/scripts/stack-base-guard.mjs --stack-of <owner/repo> <n>
// Exit codes: 0 pass (always, with --top), 1 a base that isn't the default branch outside a
// stack (and not a release or cherry-pick PR into `release`), 2 could not run. It logs the
// event's base: what a stacked run sees. --stack-of exits 0 with the stack or null, 2 when it can't
// read the stacks.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

import { CannotRun, isMain, readEvent } from "./diff.mjs";

const WAIT_MS = 10_000;
// GET stacks answers at most 100 stacks a page.
const PAGE = 100;
// The branch Vercel deploys as production (ADR-0002, "Release gate", D1): a fixed name, as `main` is.
const RELEASE = "release";
// A lane branch, `<N>-<slug>`: open-pr.sh's grammar without its cloud `claude/<name>` form, which
// the admin's decision for cherry-picks into `release` doesn't name (#984).
const LANE = /^[0-9]+-[a-z0-9]+(-[a-z0-9]+)*$/;

const intoRelease = (pr) => pr.base.ref === RELEASE;

/** Why a PR into `release` passes by name, or null: its head must be a branch of this repository. */
const whyReleasePasses = (event) => {
	const head = event.pull_request.head;
	if (head?.repo?.full_name !== event.repository.full_name) return null;

	if (head.ref === event.repository.default_branch) return "the release PR";
	if (LANE.test(head.ref ?? "")) return "a cherry-pick PR from a lane branch";
	return null;
};

/**
 * PR `n`'s native stack, `{ number, base, position, size, parts }`, or null outside one. `parts`
 * are GET stacks' `pull_requests`, bottom to top, closed and merged ones included; `position` is
 * 1-based among them. `listStacks(page)` answers one page of GET stacks?per_page=100. An open stack
 * wins over a closed one that still lists the PR. Never reads pulls/<n>'s `stack` (#1167).
 */
export const stackOf = async (n, { listStacks }) => {
	let closed = null;
	for (let page = 1; ; page++) {
		const stacks = (await listStacks(page)) ?? [];
		for (const s of stacks) {
			const parts = s.pull_requests ?? [];
			const i = parts.findIndex((p) => p.number === n);
			if (i < 0) continue;

			const stack = { number: s.number, base: s.base, position: i + 1, size: parts.length, parts };
			if (s.open !== false) return stack;
			closed ??= stack;
		}
		if (stacks.length < PAGE) return closed;
	}
};

/**
 * The PR's stack, or null: up to `tries` times, 10 s apart, for a PR based on another branch (it
 * can only be a stacked part, or a hand-chained PR), and once for a PR on the default branch.
 */
const findStack = async (event, { listStacks, sleep, tries = 6 }) => {
	const pr = event.pull_request;
	const attempts = pr.base.ref === event.repository.default_branch ? 1 : tries;
	let failure = null;
	for (let i = 0; i < attempts; i++) {
		if (i > 0) await sleep(WAIT_MS);
		try {
			const stack = await stackOf(pr.number, { listStacks });
			if (stack) return stack;
			failure = null;
		} catch (e) {
			failure = e; // asked again next round; thrown only if the last round failed too
		}
	}
	if (failure) throw failure;
	return null;
};

const requirePr = (event) => {
	if (!event?.pull_request?.base?.ref || !event?.repository?.default_branch)
		throw new CannotRun("the event has no pull_request base or default branch");
};

/**
 * Whether typecheck, lint and test should run. False only for a stack's lower part whose head the
 * top open part's head already contains, so the top part's run covers it; never for a PR into
 * `release`, which no stack holds. A push to a lower part without `scripts/stack.sh update`, or a
 * top part that left the stack, runs the suite here, or a stack merge could land code no test ran
 * on. `listStacks(page)` and `compare(base, head)` (the compare endpoint's status) come from REST.
 */
export const isTopPart = async (event, deps) => {
	if (!event?.pull_request) return true; // a push to main: run on what landed
	requirePr(event);
	if (intoRelease(event.pull_request)) return true;

	const stack = await findStack(event, deps);
	if (!stack || stack.position === stack.size) return true;
	return !(await topCovers(event.pull_request, stack, deps));
};

/** Whether the stack's top open part, another PR, has a head that contains this part's head. */
const topCovers = async (pr, stack, { compare }) => {
	const open = stack.parts.filter((p) => p.state === "open");
	const top = open.at(-1);
	if (!top || top.number === pr.number) return false;

	const status = await compare(pr.head.sha, top.head.sha);
	return status === "ahead" || status === "identical";
};

/**
 * The verdict for a PR event: `{ ok, message }`. `listStacks(page)` answers GET stacks; it's called
 * only when the base isn't the default branch and the PR isn't one `release` takes by name.
 */
export const checkStackBase = async (event, { listStacks, sleep, tries = 6 }) => {
	requirePr(event);
	const pr = event.pull_request;
	const main = event.repository.default_branch;
	const base = pr.base.ref;
	if (base === main) return { ok: true, message: `base is ${main}` };

	const passesBy = intoRelease(pr) ? whyReleasePasses(event) : null;
	if (passesBy) return { ok: true, message: `${pr.head.ref} into ${RELEASE}: ${passesBy}` };

	const stack = await findStack(event, { listStacks, sleep, tries });
	if (stack) {
		return {
			ok: true,
			message: `base ${base} is the part below: part ${stack.position} of ${stack.size} of stack #${stack.number}`,
		};
	}
	return {
		ok: false,
		message:
			`#${pr.number} is based on ${base}, not ${main}, and isn't in a native stack: a hand-chained PR. ` +
			'Open related PRs with scripts/stack.sh, which links them as a stack (CONSTRAINTS.md, "Split size"), ' +
			`or retarget this PR to ${main}.`,
	};
};

const apiGet = (repo, token) => async (path) => {
	const res = await globalThis.fetch(`https://api.github.com/repos/${repo}/${path}`, {
		headers: {
			accept: "application/vnd.github+json",
			...(token ? { authorization: `Bearer ${token}` } : {}),
		},
	});
	if (!res.ok) throw new CannotRun(`GET ${path} answered ${res.status}`);
	return res.json();
};

const listing = (page) => `stacks?per_page=${PAGE}&page=${page}`;

/** --stack-of: the stack as JSON, or null, through `gh api` (the caller's own token). */
const printStackOf = async ([repo, n]) => {
	if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !/^[1-9][0-9]*$/.test(n ?? ""))
		throw new CannotRun("usage: --stack-of <owner/repo> <pr number>");

	const listStacks = (page) =>
		JSON.parse(execFileSync("gh", ["api", `repos/${repo}/${listing(page)}`], { encoding: "utf8" }));
	console.log(JSON.stringify(await stackOf(Number(n), { listStacks })));
	return 0;
};

const main = async () => {
	const at = process.argv.indexOf("--stack-of");
	if (at > 0) return printStackOf(process.argv.slice(at + 1));

	const event = readEvent();
	const get = apiGet(
		event?.repository?.full_name ?? process.env.GITHUB_REPOSITORY,
		process.env.GITHUB_TOKEN,
	);
	const deps = {
		listStacks: (page) => get(listing(page)),
		compare: async (base, head) => (await get(`compare/${base}...${head}`)).status,
		sleep: (ms) => delay(ms),
	};
	// Evidence for #264: what a stacked part's run sees. A branch name only.
	console.log(`stack-base: event base ${JSON.stringify(event?.pull_request?.base?.ref ?? null)}`);
	if (process.argv.includes("--top")) {
		const top = await isTopPart(event, deps);
		appendFileSync(process.env.GITHUB_OUTPUT ?? "/dev/stdout", `top=${top}\n`);
		console.log(`stack-base: top=${top}`);
		return 0;
	}
	const r = await checkStackBase(event, deps);
	if (r.ok) {
		console.log(`stack-base: pass (${r.message})`);
		return 0;
	}
	console.log(`::error title=guard / stack-base::${r.message}`);
	console.error(`stack-base: ${r.message}`);
	return 1;
};

if (isMain(import.meta.url)) {
	try {
		process.exitCode = await main();
	} catch (e) {
		console.error(
			`stack-base: cannot run: ${e instanceof CannotRun ? e.message : (e?.stack ?? e)}`,
		);
		process.exitCode = 2;
	}
}
