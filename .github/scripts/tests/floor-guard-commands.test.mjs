// Every required check's command is a check (#533): the jobs of the real `.github/workflows/` that
// back a check in ADR-0002's table each run a command `CHECK_STEP` knows, and removing that line,
// a one-line `run:` or a line inside a `run: |` block, reads as `check-removed`. A new required job
// whose command has no pattern fails the first test. In their own file, so other work on the guard
// merges cleanly.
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
const commands = jobs.flatMap((j) =>
	j.lines.filter((l) => CHECK_STEP.test(l.text)).map((l) => ({ ...l, path: j.path, job: j.id })),
);

let repo;
afterEach(() => repo?.cleanup());

describe("the required jobs of the real workflows (#533)", () => {
	it("finds them", () => {
		expect(jobs.map((j) => j.name)).toEqual(
			expect.arrayContaining(["guard / floor", "ci / test", "guard / secrets", "guard / pr-body"]),
		);
	});

	it.each(jobs.map((j) => [`${j.path} ${j.id} (${j.name})`, j]))(
		"%s runs a command the guard counts as a check",
		(_, j) => {
			expect(j.lines.filter((l) => CHECK_STEP.test(l.text))).not.toEqual([]);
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
