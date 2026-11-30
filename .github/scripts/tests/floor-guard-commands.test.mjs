// Every required check's command is a check (#533): each job of the real `.github/workflows/` that
// backs a check in ADR-0002's table, or that the guard holds by its id, has its check commands
// listed in COMMANDS below; each listed line matches `CHECK_STEP`, and removing it, a one-line
// `run:` or a line inside a `run: |` block, reads as `check-removed`. A new required job with no
// entry fails a test, and so does a listed command with no pattern. In their own file, so other
// work on the guard merges cleanly.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { CHECK_STEP, GUARDED_JOBS, requiredChecks } from "../floor-guard.mjs";
import { makeRepo } from "./test-repo.mjs";

const SCRIPT = fileURLToPath(new URL("../floor-guard.mjs", import.meta.url));
const ROOT = new URL("../../../", import.meta.url);
const real = (path) => readFileSync(new URL(path, ROOT), "utf8");
const ADR = "docs/adr/0002-github-platform.md";
const CONSTRAINTS = `# Constraints\n\n## Exceptions\n\n| ID | Rule | Path | Reason | Owner | Expires |\n|---|---|---|---|---|---|\n| _none_ | | | | | |\n`;

const required = new Set(requiredChecks(real(ADR).split("\n")));
// Each required job of each workflow, or one the guard holds by its id (GUARDED_JOBS), with its
// lines (1-based) that are code, not comments: `{ path, id, name, lines: [{ line, text }] }`.
const jobs = readdirSync(new URL(".github/workflows/", ROOT))
	.filter((f) => /\.ya?ml$/.test(f))
	.flatMap((f) => {
		const path = `.github/workflows/${f}`;
		const out = [];
		let inJobs = false;
		let job = null;
		real(path)
			.split("\n")
			.forEach((text, i) => {
				if (/^\S/.test(text)) {
					inJobs = /^jobs:\s*$/.test(text);
					job = null;
					return;
				}
				const id = inJobs && /^ {2}([\w-]+):\s*$/.exec(text);
				if (id) out.push((job = { path, id: id[1], name: null, lines: [] }));
				if (!job || /^\s*#/.test(text)) return;
				const name = /^ {4}name:\s*(.+?)\s*(#.*)?$/.exec(text);
				if (name) job.name = name[1].replace(/^(["'])(.*)\1$/, "$2");
				job.lines.push({ line: i + 1, text });
			});
		return out;
	})
	.filter((j) => required.has(j.name) || GUARDED_JOBS.has(j.id));
// Each required job's check commands, by `<workflow file>#<job id>`: a line of the job that holds
// the text is the command. Written out by hand, not read through `CHECK_STEP`, so a command the
// pattern misses fails its test. A new required job, or a new check in one, adds its line here.
const COMMANDS = {
	"acceptance-guard.yml#acceptance-guard": ['acceptance-guard.mjs"'],
	"ci.yml#stack": ['stack-base-guard.mjs" --top'],
	"ci.yml#typecheck": ["pnpm typecheck", "pnpm --filter @sunny-pastures/web build"],
	"ci.yml#lint": [
		"pnpm audit:changed",
		"pnpm lint",
		"pnpm format:check",
		"pnpm format:md",
		"pnpm db:check",
	],
	"ci.yml#test": ["SIM_PROPERTY_RUNS", "pnpm test", "coverage-gate.mjs"],
	"ci.yml#acceptance": ["pnpm test:acceptance"],
	"ci.yml#ui": ["playwright test"],
	"ci.yml#determinism": ["pnpm determinism"],
	"ci.yml#boundaries": ["pnpm boundaries"],
	"ci.yml#bench": ["pnpm bench"],
	"ci.yml#scripts": ["playwright-pin.sh", "shell-suites.sh", "grep -q '^SKIP (root): '"],
	"ci.yml#floor": ['floor-guard.mjs" --base'],
	"code-owned.yml#code-owned": ["code-owned-guard.mjs"],
	"pr-body.yml#pr-body": ["pr-body-guard.mjs"],
	"pr-body.yml#stack-base": ['stack-base-guard.mjs"'],
	"security.yml#secrets": ["gitleaks git"],
	"security.yml#audit": ["pnpm audit --audit-level"],
	"security.yml#code-scan": ["semgrep scan"],
};
const key = (j) => `${j.path.replace(".github/workflows/", "")}#${j.id}`;
const commands = jobs.flatMap((j) =>
	(COMMANDS[key(j)] ?? []).flatMap((cmd) =>
		j.lines
			.filter((l) => l.text.includes(cmd))
			.map((l) => ({ ...l, cmd, path: j.path, job: j.id })),
	),
);

let repo;
afterEach(() => repo?.cleanup());

describe("the required jobs of the real workflows (#533)", () => {
	it("finds them", () => {
		expect(jobs.map((j) => j.name)).toEqual(
			expect.arrayContaining(["guard / floor", "ci / test", "guard / secrets", "guard / pr-body"]),
		);
	});

	it("lists the check commands of every required job, and no other job", () => {
		expect(jobs.map(key).sort()).toEqual(Object.keys(COMMANDS).sort());
	});

	it.each(jobs.map((j) => [key(j), j]))("%s holds each of its listed commands", (k, j) => {
		for (const cmd of COMMANDS[k] ?? [])
			expect(
				j.lines.some((l) => l.text.includes(cmd)),
				cmd,
			).toBe(true);
	});

	it.each(commands.map((c) => [`${c.path}:${c.line} (${c.job})`, c]))(
		"the guard counts %s as a check",
		(_, c) => {
			expect(c.text).toMatch(CHECK_STEP);
		},
	);

	it.each(commands.map((c) => [`${c.path}:${c.line} (${c.job})`, c]))(
		"removing %s reads as check-removed",
		(_, c) => {
			const text = real(c.path);
			repo = makeRepo({ "CONSTRAINTS.md": CONSTRAINTS, [ADR]: real(ADR), [c.path]: text });
			const lines = text.split("\n");
			lines.splice(c.line - 1, 1);
			repo.write({ [c.path]: lines.join("\n") });
			const r = repo.run(SCRIPT, [], { FLOOR_GUARD_TODAY: "2026-11-10" });
			expect(r.code).toBe(1);
			expect(r.out).toContain(`[check-removed] ${c.path}:${c.line} (old)`);
		},
	);
});
