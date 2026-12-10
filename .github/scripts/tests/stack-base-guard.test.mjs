import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { checkStackBase, isTopPart } from "../stack-base-guard.mjs";

const SCRIPT = fileURLToPath(new URL("../stack-base-guard.mjs", import.meta.url));
const STACK = { number: 305, position: 2, size: 2, base: { ref: "main" } };

const REPO = "sssoto17/sunny-pastures";
const event = (base, stack = null, head = "296-stack-guard", headRepo = REPO) => ({
	repository: { full_name: REPO, default_branch: "main" },
	pull_request: {
		number: 296,
		head: { sha: "own", ref: head, repo: headRepo && { full_name: headRepo } },
		base: { ref: base },
		stack,
	},
});

// A getPull that answers from a list, one entry per call, and counts its calls.
const answers = (...stacks) => {
	const calls = [];
	const getPull = async (n) => {
		calls.push(n);
		return { number: n, stack: stacks[Math.min(calls.length - 1, stacks.length - 1)] };
	};
	return { calls, getPull };
};
const noSleep = () => Promise.resolve();

// The stack as GET stacks/<n> lists it (#296 below #297), and the compare endpoint's status for
// own...<top part's head>: "ahead" or "identical" means the top part contains this part's head.
const stackOf = (status = "ahead", topState = "open") => {
	const compared = [];
	return {
		compared,
		getStack: async () => ({
			pull_requests: [
				{ number: 296, state: "open", head: { sha: "own" } },
				{ number: 297, state: topState, head: { sha: "top" } },
			],
		}),
		compare: async (base, head) => {
			compared.push([base, head]);
			return status;
		},
	};
};

describe("checkStackBase", () => {
	it("passes a PR on the default branch without asking GitHub", async () => {
		const { calls, getPull } = answers(null);
		const r = await checkStackBase(event("main"), { getPull, sleep: noSleep });
		expect(r.ok).toBe(true);
		expect(calls).toEqual([]);
	});

	it("passes a part of a native stack, from the event", async () => {
		const { calls, getPull } = answers(null);
		const r = await checkStackBase(event("270-closing-links", STACK), { getPull, sleep: noSleep });
		expect(r.ok).toBe(true);
		expect(r.message).toContain("part 2 of 2 of stack #305");
		expect(calls).toEqual([]);
	});

	it("fails a hand-chained PR: a base that isn't main, and no stack", async () => {
		const { calls, getPull } = answers(null);
		const r = await checkStackBase(event("270-closing-links"), {
			getPull,
			sleep: noSleep,
			tries: 3,
		});
		expect(r.ok).toBe(false);
		expect(r.message).toContain("270-closing-links");
		expect(r.message).toContain("scripts/stack.sh");
		expect(calls).toEqual([296, 296, 296]);
	});

	// scripts/stack.sh opens the PRs first and links the stack after, so the `opened` run can start
	// before the stack exists: it asks again before failing.
	it("passes once the stack appears while it waits", async () => {
		const { calls, getPull } = answers(null, null, STACK);
		const waits = [];
		const r = await checkStackBase(event("270-closing-links"), {
			getPull,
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
			return { stack: STACK };
		};
		const r = await checkStackBase(event("270-closing-links"), { getPull: flaky, sleep: noSleep });
		expect(r.ok).toBe(true);
		const down = () => Promise.reject(new Error("HTTP 502"));
		await expect(
			checkStackBase(event("270-closing-links"), { getPull: down, sleep: noSleep, tries: 2 }),
		).rejects.toThrow("HTTP 502");
	});

	// The release gate (ADR-0002, "Release gate", D1 and D8; #984): the release PR is `main` into
	// `release`, and a fix during a playtest is a cherry-pick PR from a lane branch into `release`.
	// Neither is in a stack, so the guard passes them by name, without asking GitHub.
	it("passes the release PR, main into release, without asking GitHub", async () => {
		const { calls, getPull } = answers(null);
		const r = await checkStackBase(event("release", null, "main"), { getPull, sleep: noSleep });
		expect(r).toEqual({ ok: true, message: "main into release: the release PR" });
		expect(calls).toEqual([]);
	});

	it("passes a cherry-pick PR from a lane branch into release", async () => {
		const { calls, getPull } = answers(null);
		for (const head of ["984-fix-crash", "7-x", "1203-hotfix-v0-5-1"]) {
			const r = await checkStackBase(event("release", null, head), { getPull, sleep: noSleep });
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
			const { calls, getPull } = answers(null);
			const r = await checkStackBase(event("release", null, head), {
				getPull,
				sleep: noSleep,
				tries: 2,
			});
			expect(r.ok, head).toBe(false);
			expect(r.message).toContain("based on release, not main");
			expect(calls).toEqual([296, 296]);
		}
	});

	// A fork's branch can carry any name, `main` included: only this repository's branches pass.
	it("fails main or a lane branch from a fork into release", async () => {
		for (const [head, repo] of [
			["main", "someone/sunny-pastures"],
			["984-fix-crash", "someone/sunny-pastures"],
			["main", null],
		]) {
			const { getPull } = answers(null);
			const r = await checkStackBase(event("release", null, head, repo), {
				getPull,
				sleep: noSleep,
				tries: 1,
			});
			expect(r.ok, `${repo}:${head}`).toBe(false);
		}
	});

	it("still passes a native stack part into release, whatever its head", async () => {
		const { getPull } = answers(null);
		const r = await checkStackBase(event("release", STACK, "claude/x"), {
			getPull,
			sleep: noSleep,
		});
		expect(r.ok).toBe(true);
	});

	it("still fails a lane head on another lane's base", async () => {
		const { getPull } = answers(null);
		const r = await checkStackBase(event("270-closing-links", null, "984-fix-crash"), {
			getPull,
			sleep: noSleep,
			tries: 1,
		});
		expect(r.ok).toBe(false);
	});

	it("reads the default branch from the event, not a fixed name", async () => {
		const e = event("trunk");
		e.repository.default_branch = "trunk";
		const r = await checkStackBase(e, { getPull: answers(null).getPull, sleep: noSleep });
		expect(r.ok).toBe(true);
	});
});

// ci.yml's `ci / stack` job: typecheck, lint and test run unless this says the PR is a lower part.
describe("isTopPart", () => {
	const top = { ...STACK, position: 2, size: 2 };
	const lower = { ...STACK, position: 1, size: 2 };

	it("is true on a push to main, without asking GitHub", async () => {
		const { calls, getPull } = answers(lower);
		expect(await isTopPart({ ref: "refs/heads/main" }, { getPull, sleep: noSleep })).toBe(true);
		expect(calls).toEqual([]);
	});

	it("reads the position from the event's stack", async () => {
		const { calls, getPull } = answers(null);
		expect(await isTopPart(event("main", lower), { getPull, sleep: noSleep, ...stackOf() })).toBe(
			false,
		);
		expect(await isTopPart(event("270-closing-links", top), { getPull, sleep: noSleep })).toBe(
			true,
		);
		expect(calls).toEqual([]);
	});

	// On `opened` the event has no stack yet: scripts/stack.sh links it after opening the PRs.
	it("waits for the stack of a part on another part", async () => {
		const { calls, getPull } = answers(null, top);
		expect(await isTopPart(event("270-closing-links"), { getPull, sleep: noSleep })).toBe(true);
		expect(calls).toHaveLength(2);
		const second = answers(null, lower);
		const r = await isTopPart(event("270-closing-links"), {
			getPull: second.getPull,
			sleep: noSleep,
			...stackOf(),
		});
		expect(r).toBe(false);
	});

	it("asks once, without waiting, for a PR on main", async () => {
		const { calls, getPull } = answers(null, lower);
		expect(await isTopPart(event("main"), { getPull, sleep: noSleep })).toBe(true);
		expect(calls).toEqual([296]);
		const deps = { ...answers(lower), sleep: noSleep, ...stackOf() };
		expect(await isTopPart(event("main"), deps)).toBe(false);
	});

	// A lower part skips only while the top part's run covers its head (#264's fix round): a push
	// to a lower part without `scripts/stack.sh update`, or a top part that left the stack, would
	// otherwise let a stack merge land code no test ran on.
	it("skips a lower part only when the top part's head contains its own", async () => {
		const ok = stackOf("identical");
		expect(await isTopPart(event("main", lower), { sleep: noSleep, ...ok })).toBe(false);
		expect(ok.compared).toEqual([["own", "top"]]);
		for (const status of ["behind", "diverged"]) {
			const stale = stackOf(status);
			expect(await isTopPart(event("main", lower), { sleep: noSleep, ...stale })).toBe(true);
		}
	});

	// A PR into release is never a stacked part (ADR-0002, "Release gate", D7.2): typecheck, lint
	// and test always run on it, and it doesn't wait a minute for a stack that never comes.
	it("is true for a PR into release, without asking GitHub", async () => {
		for (const head of ["main", "984-fix-crash", "claude/x"]) {
			const { calls, getPull } = answers(null, { ...STACK, position: 1 });
			expect(await isTopPart(event("release", null, head), { getPull, sleep: noSleep })).toBe(true);
			expect(calls).toEqual([]);
		}
	});

	it("runs a lower part when no open part is left above it", async () => {
		const left = stackOf("ahead", "closed");
		expect(await isTopPart(event("main", lower), { sleep: noSleep, ...left })).toBe(true);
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

	it("exits 0 for a stacked part and logs the stack it saw", () => {
		const r = run(event("270-closing-links", STACK));
		expect(r.status).toBe(0);
		expect(r.stdout).toContain('"position":2');
	});

	it("--top writes top=true to $GITHUB_OUTPUT for a stack's top part, and exits 0", () => {
		dir = mkdtempSync(join(tmpdir(), "stack-base-"));
		const path = join(dir, "event.json");
		const out = join(dir, "output");
		writeFileSync(path, JSON.stringify(event("main", { ...STACK, position: 2, size: 2 })));
		const r = spawnSync(process.execPath, [SCRIPT, "--top"], {
			encoding: "utf8",
			env: { PATH: process.env.PATH, GITHUB_EVENT_PATH: path, GITHUB_OUTPUT: out },
		});
		expect(r.status).toBe(0);
		expect(readFileSync(out, "utf8")).toBe("top=true\n");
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
