// ci.yml on a PR into `release` (#984; ADR-0002, "Release gate", D7.2): every job runs, lint, test,
// acceptance and ui diff from `origin/release`, the PR's own base, and `ci / acceptance`, `ci / ui`
// and the `db` project of `ci / test` are never path-skipped. A PR on `main`, a stacked part and a push to
// `main` read exactly as before. The expressions run through gh-expr on event fixtures, and the
// "Choose" steps' own shell runs, so the test reads what GitHub runs rather than the workflow's text.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { evaluate, yamlValue } from "./gh-expr.mjs";
import { runBlock } from "./workflow-step.mjs";

const CI = readFileSync(new URL("../../workflows/ci.yml", import.meta.url), "utf8");
const job = (id) => CI.slice(CI.indexOf(`\n  ${id}:\n`));

const pr = (base, stack = null) => ({
	event_name: "pull_request",
	base_ref: base,
	event: {
		repository: { default_branch: "main" },
		pull_request: { number: 984, base: { ref: base }, stack },
	},
});
const PUSH = {
	event_name: "push",
	base_ref: "",
	event: { repository: { default_branch: "main" }, before: "abc123" },
};
const STACKED = pr("983-lower-part", { base: { ref: "main" } });

// The jobs whose SINCE says what changed. `guard / floor` keeps its base (#984's PR asks): the
// floor guard reads any edit to its own job as a weakened bar.
const DIFFING = ["lint", "test", "acceptance", "ui"];

describe("ci.yml's diff base", () => {
	it.each(DIFFING)("%s reads SINCE from origin/release on a PR into release", (id) => {
		const since = yamlValue(job(id), "SINCE", { indent: 6 });
		expect(evaluate(since, { github: pr("release") })).toBe("origin/release");
	});

	it.each(DIFFING)("%s reads SINCE as before on main, a stacked part and a push", (id) => {
		const since = yamlValue(job(id), "SINCE", { indent: 6 });
		expect(evaluate(since, { github: pr("main") })).toBe("origin/main");
		// A stacked part reads from the stack's base, and from main while GitHub hasn't linked it.
		expect(evaluate(since, { github: STACKED })).toBe("origin/main");
		expect(evaluate(since, { github: pr("983-lower-part") })).toBe("origin/main");
		expect(evaluate(since, { github: PUSH })).toBe("abc123");
	});
});

// Each "Choose" step's shell, run as the workflow has it, with the runner's own variables.
const STEPS = [
	["acceptance", "Choose whether to run", "run"],
	["ui", "Choose whether to run", "run"],
	["test", "Choose the Vitest projects", "stack"],
];

describe("ci.yml's Choose steps", () => {
	let dir;
	afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

	// A throwaway repo whose HEAD changes nothing since `origin/main`, so a PR on main skips.
	const repo = () => {
		dir = mkdtempSync(join(tmpdir(), "release-ci-"));
		const git = (...a) =>
			spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], {
				cwd: dir,
				encoding: "utf8",
			});
		git("init", "-q", "-b", "main");
		git("commit", "-q", "--allow-empty", "-m", "base");
		git("update-ref", "refs/remotes/origin/main", "HEAD");
		return dir;
	};
	const choose = (id, step, env) => {
		const cwd = repo();
		const out = join(cwd, "output");
		const r = spawnSync("bash", ["-euo", "pipefail", "-c", runBlock(job(id), step)], {
			cwd,
			encoding: "utf8",
			env: {
				PATH: process.env.PATH,
				GITHUB_OUTPUT: out,
				GITHUB_STEP_SUMMARY: join(cwd, "summary"),
				...env,
			},
		});
		expect(r.status, r.stderr).toBe(0);
		return { output: readFileSync(out, "utf8"), summary: r.stdout };
	};

	// SINCE names a ref the repo doesn't have: the step would fail if it diffed, so a pass shows
	// that a PR into release runs without reading the diff at all.
	it.each(STEPS)("%s: %s always runs on a PR into release", (id, step, key) => {
		const r = choose(id, step, {
			GITHUB_EVENT_NAME: "pull_request",
			GITHUB_BASE_REF: "release",
			SINCE: "origin/release",
		});
		expect(r.output).toBe(`${key}=true\n`);
		expect(r.summary).toContain("a PR into release always");
	});

	it.each(STEPS)("%s: %s still skips an untouched PR on main", (id, step, key) => {
		const r = choose(id, step, {
			GITHUB_EVENT_NAME: "pull_request",
			GITHUB_BASE_REF: "main",
			SINCE: "origin/main",
		});
		expect(r.output).toBe(`${key}=false\n`);
	});

	it.each(STEPS)("%s: %s still runs on a push to main", (id, step, key) => {
		const r = choose(id, step, { GITHUB_EVENT_NAME: "push", SINCE: "abc123" });
		expect(r.output).toBe(`${key}=true\n`);
	});
});
