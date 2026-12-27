import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { checkStackBase, isTopPart, stackOf } from "../stack-base-guard.mjs";

const SCRIPT = fileURLToPath(new URL("../stack-base-guard.mjs", import.meta.url));
// Where #296 sits in stack #305: part `position` of `size`.
const STACK = { position: 2, size: 2 };

const REPO = "sssoto17/sunny-pastures";
// The event carries no `stack`: GitHub stopped serving it (#1167). `stack` puts one there anyway,
// to show the guard never reads it.
const event = (base, stack = null, head = "296-stack-guard", headRepo = REPO) => ({
	repository: { full_name: REPO, default_branch: "main" },
	pull_request: {
		number: 296,
		head: { sha: "own", ref: head, repo: headRepo && { full_name: headRepo } },
		base: { ref: base },
		...(stack && { stack: { number: 305, ...stack, base: { ref: "main" } } }),
	},
});

// Stack #305 as GET stacks lists it: #296 at `position`, its top part #400+ (head `top`) in `top`'s
// state, every part below open.
const listed = ({ position, size }, top = "open") => ({
	number: 305,
	base: { ref: "main" },
	open: true,
	pull_requests: Array.from({ length: size }, (_, i) => {
		if (i + 1 === position) return { number: 296, state: "open", head: { sha: "own" } };
		const last = i === size - 1;
		return { number: 400 + i, state: last ? top : "open", head: { sha: last ? "top" : `p${i}` } };
	}),
});

// A listStacks that answers one GET stacks page a round, from a list (null: no stack lists #296),
// and counts the pages it was asked for.
const answers = (...rounds) => {
	const calls = [];
	const listStacks = async (page) => {
		calls.push(page);
		const r = rounds[Math.min(calls.length - 1, rounds.length - 1)];
		return r ? [listed(r)] : [];
	};
	return { calls, listStacks };
};
const noSleep = () => Promise.resolve();

// A lower part's stack (#296 below the top part) and the compare endpoint's status for
// own...<top part's head>: "ahead" or "identical" means the top part contains this part's head.
const covering = (status = "ahead", topState = "open") => {
	const compared = [];
	return {
		compared,
		listStacks: async () => [listed({ position: 1, size: 2 }, topState)],
		compare: async (base, head) => {
			compared.push([base, head]);
			return status;
		},
	};
};

describe("stackOf", () => {
	const page = (from, count) =>
		Array.from({ length: count }, (_, i) => ({
			number: from + i,
			open: true,
			pull_requests: [{ number: 10_000 + from + i }, { number: 20_000 + from + i }],
		}));

	it("finds a PR's stack, its place and its parts, from GET stacks", async () => {
		const s = await stackOf(296, { listStacks: async () => [listed({ position: 2, size: 3 })] });
		expect(s).toMatchObject({ number: 305, base: { ref: "main" }, position: 2, size: 3 });
		expect(s.parts.map((p) => p.number)).toEqual([400, 296, 402]);
	});

	it("reads the next page while a page is full, and stops at a short one", async () => {
		const pages = [];
		const listStacks = async (n) => {
			pages.push(n);
			return n === 1 ? page(1, 100) : [...page(101, 3), listed({ position: 1, size: 2 })];
		};
		expect((await stackOf(296, { listStacks }))?.number).toBe(305);
		expect(pages).toEqual([1, 2]);
		pages.length = 0;
		expect(await stackOf(297, { listStacks })).toBeNull();
		expect(pages).toEqual([1, 2]);
	});

	it("prefers an open stack to a closed one that still lists the PR", async () => {
		const closed = { ...listed({ position: 1, size: 2 }), number: 300, open: false };
		const listStacks = async () => [closed, listed({ position: 1, size: 2 })];
		expect((await stackOf(296, { listStacks })).number).toBe(305);
		expect((await stackOf(296, { listStacks: async () => [closed] })).number).toBe(300);
	});
});

describe("checkStackBase", () => {
	it("passes a PR on the default branch without asking GitHub", async () => {
		const { calls, listStacks } = answers(null);
		const r = await checkStackBase(event("main"), { listStacks, sleep: noSleep });
		expect(r.ok).toBe(true);
		expect(calls).toEqual([]);
	});

	it("passes a part of a native stack, from the stacks API", async () => {
		const { calls, listStacks } = answers(STACK);
		const r = await checkStackBase(event("270-closing-links"), { listStacks, sleep: noSleep });
		expect(r.ok).toBe(true);
		expect(r.message).toContain("part 2 of 2 of stack #305");
		expect(calls).toEqual([1]);
	});

	// #1167: GET pulls/<n> stopped serving `stack`. A field that comes back is never read: the
	// stacks API alone says whether the PR is a part.
	it("ignores a stack field on the event", async () => {
		const { calls, listStacks } = answers(null);
		const r = await checkStackBase(event("270-closing-links", STACK), {
			listStacks,
			sleep: noSleep,
			tries: 1,
		});
		expect(r.ok).toBe(false);
		expect(calls).toEqual([1]);
	});

	it("fails a hand-chained PR: a base that isn't main, and no stack", async () => {
		const { calls, listStacks } = answers(null);
		const r = await checkStackBase(event("270-closing-links"), {
			listStacks,
			sleep: noSleep,
			tries: 3,
		});
		expect(r.ok).toBe(false);
		expect(r.message).toContain("270-closing-links");
		expect(r.message).toContain("scripts/stack.sh");
		expect(calls).toEqual([1, 1, 1]);
	});

	// scripts/stack.sh opens the PRs first and links the stack after, so the `opened` run can start
	// before the stack exists: it asks again before failing.
	it("passes once the stack appears while it waits", async () => {
		const { calls, listStacks } = answers(null, null, STACK);
		const waits = [];
		const r = await checkStackBase(event("270-closing-links"), {
			listStacks,
			sleep: async (ms) => waits.push(ms),
			tries: 5,
		});
		expect(r.ok).toBe(true);
		expect(calls).toHaveLength(3);
		expect(waits).toEqual([10000, 10000]);
	});

	it("asks again after a failed lookup, and fails only when the last one fails", async () => {
		let n = 0;
		const flaky = async () => {
			n += 1;
			if (n === 1) throw new Error("HTTP 502");
			return [listed(STACK)];
		};
		const r = await checkStackBase(event("270-closing-links"), {
			listStacks: flaky,
			sleep: noSleep,
		});
		expect(r.ok).toBe(true);
		const down = () => Promise.reject(new Error("HTTP 502"));
		await expect(
			checkStackBase(event("270-closing-links"), { listStacks: down, sleep: noSleep, tries: 2 }),
		).rejects.toThrow("HTTP 502");
	});

	// The release gate (ADR-0002, "Release gate", D1 and D8; #984): the release PR is `main` into
	// `release`, and a fix during a playtest is a cherry-pick PR from a lane branch into `release`.
	// Neither is in a stack, so the guard passes them by name, without asking GitHub.
	it("passes the release PR, main into release, without asking GitHub", async () => {
		const { calls, listStacks } = answers(null);
		const r = await checkStackBase(event("release", null, "main"), { listStacks, sleep: noSleep });
		expect(r).toEqual({ ok: true, message: "main into release: the release PR" });
		expect(calls).toEqual([]);
	});

	it("passes a cherry-pick PR from a lane branch into release", async () => {
		const { calls, listStacks } = answers(null);
		for (const head of ["984-fix-crash", "7-x", "1203-hotfix-v0-5-1"]) {
			const r = await checkStackBase(event("release", null, head), { listStacks, sleep: noSleep });
			expect(r.ok).toBe(true);
			expect(r.message).toBe(`${head} into release: a cherry-pick PR from a lane branch`);
		}
		expect(calls).toEqual([]);
	});

	it("fails any other head into release, as a hand-chained PR", async () => {
		for (const head of [
			"claude/fix-crash",
			"dependabot/npm_and_yarn/next-16.2.0",
			"984-Fix-Crash",
			"984-",
			"fix-984",
			"release",
			"main-2",
		]) {
			const { calls, listStacks } = answers(null);
			const r = await checkStackBase(event("release", null, head), {
				listStacks,
				sleep: noSleep,
				tries: 2,
			});
			expect(r.ok, head).toBe(false);
			expect(r.message).toContain("based on release, not main");
			expect(calls).toEqual([1, 1]);
		}
	});

	// A fork's branch can carry any name, `main` included: only this repository's branches pass.
	it("fails main or a lane branch from a fork into release", async () => {
		for (const [head, repo] of [
			["main", "someone/sunny-pastures"],
			["984-fix-crash", "someone/sunny-pastures"],
			["main", null],
		]) {
			const { listStacks } = answers(null);
			const r = await checkStackBase(event("release", null, head, repo), {
				listStacks,
				sleep: noSleep,
				tries: 1,
			});
			expect(r.ok, `${repo}:${head}`).toBe(false);
		}
	});

	it("still passes a native stack part into release, whatever its head", async () => {
		const { listStacks } = answers(STACK);
		const r = await checkStackBase(event("release", null, "claude/x"), {
			listStacks,
			sleep: noSleep,
		});
		expect(r.ok).toBe(true);
	});

	it("still fails a lane head on another lane's base", async () => {
		const { listStacks } = answers(null);
		const r = await checkStackBase(event("270-closing-links", null, "984-fix-crash"), {
			listStacks,
			sleep: noSleep,
			tries: 1,
		});
		expect(r.ok).toBe(false);
	});

	it("reads the default branch from the event, not a fixed name", async () => {
		const e = event("trunk");
		e.repository.default_branch = "trunk";
		const r = await checkStackBase(e, { listStacks: answers(null).listStacks, sleep: noSleep });
		expect(r.ok).toBe(true);
	});
});

// ci.yml's `ci / stack` job: typecheck, lint and test run unless this says the PR is a lower part.
describe("isTopPart", () => {
	const top = { ...STACK, position: 2, size: 2 };
	const lower = { ...STACK, position: 1, size: 2 };

	it("is true on a push to main, without asking GitHub", async () => {
		const { calls, listStacks } = answers(lower);
		expect(await isTopPart({ ref: "refs/heads/main" }, { listStacks, sleep: noSleep })).toBe(true);
		expect(calls).toEqual([]);
	});

	it("reads the position from the stacks API", async () => {
		expect(await isTopPart(event("main"), { sleep: noSleep, ...covering() })).toBe(false);
		const { calls, listStacks } = answers(top);
		expect(await isTopPart(event("270-closing-links"), { listStacks, sleep: noSleep })).toBe(true);
		expect(calls).toEqual([1]);
	});

	// On `opened` the stack may not exist yet: scripts/stack.sh links it after opening the PRs.
	it("waits for the stack of a part on another part", async () => {
		const { calls, listStacks } = answers(null, top);
		expect(await isTopPart(event("270-closing-links"), { listStacks, sleep: noSleep })).toBe(true);
		expect(calls).toHaveLength(2);
		const second = answers(null, lower);
		const r = await isTopPart(event("270-closing-links"), {
			listStacks: second.listStacks,
			sleep: noSleep,
			...covering(),
		});
		expect(r).toBe(false);
	});

	it("asks once, without waiting, for a PR on main", async () => {
		const { calls, listStacks } = answers(null, lower);
		expect(await isTopPart(event("main"), { listStacks, sleep: noSleep })).toBe(true);
		expect(calls).toEqual([1]);
		const deps = { ...answers(lower), sleep: noSleep, ...covering() };
		expect(await isTopPart(event("main"), deps)).toBe(false);
	});

	// A lower part skips only while the top part's run covers its head (#264's fix round): a push
	// to a lower part without `scripts/stack.sh update`, or a top part that left the stack, would
	// otherwise let a stack merge land code no test ran on.
	it("skips a lower part only when the top part's head contains its own", async () => {
		const ok = covering("identical");
		expect(await isTopPart(event("main"), { sleep: noSleep, ...ok })).toBe(false);
		expect(ok.compared).toEqual([["own", "top"]]);
		for (const status of ["behind", "diverged"]) {
			const stale = covering(status);
			expect(await isTopPart(event("main"), { sleep: noSleep, ...stale })).toBe(true);
		}
	});

	// A PR into release is never a stacked part (ADR-0002, "Release gate", D7.2): typecheck, lint
	// and test always run on it, and it doesn't wait a minute for a stack that never comes.
	it("is true for a PR into release, without asking GitHub", async () => {
		for (const head of ["main", "984-fix-crash", "claude/x"]) {
			const { calls, listStacks } = answers(null, { ...STACK, position: 1 });
			expect(await isTopPart(event("release", null, head), { listStacks, sleep: noSleep })).toBe(
				true,
			);
			expect(calls).toEqual([]);
		}
	});

	it("runs a lower part when no open part is left above it", async () => {
		const left = covering("ahead", "closed");
		expect(await isTopPart(event("main"), { sleep: noSleep, ...left })).toBe(true);
		expect(left.compared).toEqual([]);
	});
});

describe("stack-base-guard.mjs", () => {
	let dir;
	afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

	const run = (ev) => {
		dir = mkdtempSync(join(tmpdir(), "stack-base-"));
		const path = join(dir, "event.json");
		if (ev !== undefined) writeFileSync(path, JSON.stringify(ev));
		return spawnSync(process.execPath, [SCRIPT], {
			encoding: "utf8",
			env: { PATH: process.env.PATH, GITHUB_EVENT_PATH: path },
		});
	};

	it("exits 0 for a PR on main", () => {
		const r = run(event("main"));
		expect(r.status).toBe(0);
		expect(r.stdout).toContain("stack-base: pass");
	});

	// --stack-of: the shell scripts' stack reader (#1167), through a fake gh that answers GET stacks.
	const stackOfCli = (...args) => {
		dir = mkdtempSync(join(tmpdir(), "stack-base-"));
		const gh = join(dir, "gh");
		const pages = { 1: [listed(STACK)] };
		writeFileSync(join(dir, "pages.json"), JSON.stringify(pages));
		writeFileSync(
			gh,
			`#!/usr/bin/env node
const [, , api, path] = process.argv;
if (api !== "api" || !path.startsWith("repos/${REPO}/stacks?per_page=100&page=")) process.exit(9);
const pages = JSON.parse(require("node:fs").readFileSync(${JSON.stringify(join(dir, "pages.json"))}, "utf8"));
console.log(JSON.stringify(pages[path.split("page=").pop()] ?? []));
`,
			{ mode: 0o755 },
		);
		return spawnSync(process.execPath, [SCRIPT, "--stack-of", ...args], {
			encoding: "utf8",
			env: { PATH: `${dir}:${process.env.PATH}` },
		});
	};

	it("--stack-of prints a PR's stack from GET stacks, or null", () => {
		const r = stackOfCli(REPO, "296");
		expect(r.status).toBe(0);
		expect(JSON.parse(r.stdout)).toMatchObject({ number: 305, position: 2, size: 2 });
		const none = stackOfCli(REPO, "297");
		expect(none.status).toBe(0);
		expect(none.stdout).toBe("null\n");
	});

	it("--stack-of exits 2 on a bad argument, without asking GitHub", () => {
		for (const args of [[REPO], ["not a repo", "296"], [REPO, "29x"], [REPO, "0"]]) {
			const r = stackOfCli(...args);
			expect(r.status, args.join(" ")).toBe(2);
			expect(r.stderr).toContain("usage: --stack-of");
		}
	});

	// ci.yml runs typecheck, lint and test unless top is exactly "false": a lookup that can't run
	// must write nothing, so they run.
	it("--top writes nothing and exits 2 when it can't tell", () => {
		dir = mkdtempSync(join(tmpdir(), "stack-base-"));
		const path = join(dir, "event.json");
		const out = join(dir, "output");
		writeFileSync(path, JSON.stringify({ pull_request: { number: 296 } }));
		writeFileSync(out, "");
		const r = spawnSync(process.execPath, [SCRIPT, "--top"], {
			encoding: "utf8",
			env: { PATH: process.env.PATH, GITHUB_EVENT_PATH: path, GITHUB_OUTPUT: out },
		});
		expect(r.status).toBe(2);
		expect(readFileSync(out, "utf8")).toBe("");
	});

	it("exits 0 for the release PR, and 0 with top=true under --top", () => {
		const r = run(event("release", null, "main"));
		expect(r.status).toBe(0);
		expect(r.stdout).toContain("stack-base: pass (main into release: the release PR)");
		const path = join(dir, "event.json");
		const out = join(dir, "output");
		const top = spawnSync(process.execPath, [SCRIPT, "--top"], {
			encoding: "utf8",
			env: { PATH: process.env.PATH, GITHUB_EVENT_PATH: path, GITHUB_OUTPUT: out },
		});
		expect(top.status).toBe(0);
		expect(readFileSync(out, "utf8")).toBe("top=true\n");
	});

	it("exits 2, never a pass, without an event", () => {
		const r = run(undefined);
		expect(r.status).toBe(2);
		expect(r.stderr).toContain("cannot run");
	});
});
