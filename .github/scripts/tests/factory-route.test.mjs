import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { missingSteps, route, skippedSteps } from "../factory-route.mjs";

const SCRIPT = fileURLToPath(new URL("../factory-route.mjs", import.meta.url));
const at = (paths, labels = []) => route({ mode: "issue", labels, paths });
const CODE = ["check:fast", "test:related"];

// The D15 table (ADR-0012, section 3), one fixture per row, read off the table by hand.
describe("route: each D15 row", () => {
	it("any code: check:fast, test:related; code-reviewer", () => {
		expect(at(["tools/analysis/plot.py"])).toEqual({
			rows: ["code"],
			steps: CODE,
			personas: ["code-reviewer"],
		});
	});

	it("docs only: format:md; code-reviewer", () => {
		expect(at(["docs/adr/0012-factory-as-a-routed-routine.md", "GLOSSARY.md"])).toEqual({
			rows: ["docs"],
			steps: ["format:md"],
			personas: ["code-reviewer"],
		});
	});

	it("packages/sim/**: + db:start, check:task; + test-engineer", () => {
		expect(at(["packages/sim/src/plots/index.ts"])).toEqual({
			rows: ["code", "sim"],
			steps: ["db:start", ...CODE, "check:task"],
			personas: ["code-reviewer", "test-engineer"],
		});
	});

	it("UI: + db:start, Playwright Chromium and a screenshot; + accessibility and web-performance auditors", () => {
		expect(at(["apps/web/src/components/pens/Pen.tsx"])).toEqual({
			rows: ["code", "ui"],
			steps: ["db:start", ...CODE, "playwright", "screenshot"],
			personas: ["code-reviewer", "accessibility-auditor", "web-performance-auditor"],
		});
	});

	it("server, db, api, supabase/: + db:start, db:check, test:acceptance; + security, test", () => {
		expect(at(["apps/web/src/server/game/commit.ts"])).toEqual({
			rows: ["code", "server"],
			steps: ["db:start", ...CODE, "db:check", "test:acceptance"],
			personas: ["code-reviewer", "test-engineer", "security-auditor"],
		});
	});

	it(".github/**, scripts/**: + workflow lint, the scripts' tests; + security-auditor", () => {
		expect(at(["scripts/open-pr.sh"])).toEqual({
			rows: ["code", "ci"],
			steps: [...CODE, "workflow-lint", "scripts-tests"],
			personas: ["code-reviewer", "security-auditor"],
		});
	});
});

describe("route: which paths a row takes", () => {
	it.each([
		["apps/web/package.json", ["code", "ui"]],
		["apps/web/e2e/farm.spec.ts", ["code", "ui"]],
		["apps/web/src/app/page.tsx", ["code", "ui"]],
		["apps/web/src/app/api/farm/route.ts", ["code", "server"]],
		["apps/web/src/contract/index.ts", ["code", "ui", "server"]],
		["supabase/migrations/0007_x.sql", ["code", "server"]],
		["apps/web/drizzle.config.json", ["code", "ui", "server"]],
		[".github/workflows/ci.yml", ["code", "ci"]],
		[".claude/hooks/factory-stop-check.mjs", ["code", "ci"]],
		// Steering Markdown is code, and Markdown all the same: format:md checks every .md.
		[".github/factory-prompt.md", ["code", "docs", "ci"]],
		[".claude/commands/factory.md", ["code", "docs"]],
		[".agents/skills/tdd/SKILL.md", ["code", "docs"]],
		[".claude/settings.json", ["code"]],
		["packages/sim/README.md", ["docs", "sim"]],
	])("%s routes to %j", (path, rows) => {
		expect(at([path]).rows).toEqual(rows);
	});
});

describe("route: the rows add up", () => {
	it("a mixed diff gets the union of its rows, each step and persona once", () => {
		const r = at([
			"packages/sim/src/orders/index.ts",
			"apps/web/src/components/hud/Coins.tsx",
			"apps/web/src/server/api/farmRoutes.ts",
			".github/workflows/sweep.yml",
			"docs/plans/m5.md",
		]);
		expect(r).toEqual({
			rows: ["code", "docs", "sim", "ui", "server", "ci"],
			steps: [
				"db:start",
				"check:fast",
				"test:related",
				"check:task",
				"format:md",
				"db:check",
				"test:acceptance",
				"playwright",
				"screenshot",
				"workflow-lint",
				"scripts-tests",
			],
			personas: [
				"code-reviewer",
				"test-engineer",
				"security-auditor",
				"accessibility-auditor",
				"web-performance-auditor",
			],
		});
	});

	it("labels add their rows before the build, when no path is known yet", () => {
		expect(at([], ["chore", "area:ci-cd"]).rows).toEqual(["code", "ci"]);
		expect(at([], ["feature", "area:ui"]).rows).toEqual(["code", "ui"]);
		expect(at([], ["area:db"]).rows).toEqual(["code", "server"]);
		expect(at([], ["area:docs"]).rows).toEqual(["docs"]);
	});

	it("a label adds to the paths' rows and never removes one", () => {
		expect(at(["docs/x.md"], ["area:sim"]).rows).toEqual(["code", "docs", "sim"]);
		expect(at(["apps/web/src/server/auth/x.ts"], ["area:docs"]).rows).toEqual([
			"code",
			"docs",
			"server",
		]);
	});

	it("nothing known routes as code, and other labels are ignored", () => {
		expect(at([], ["factory:ready", "triage"]).rows).toEqual(["code"]);
	});

	it("every mode takes the same table, and an unknown mode throws", () => {
		for (const mode of ["issue", "revise", "conflict"]) {
			expect(route({ mode, paths: ["scripts/x.sh"] }).rows).toEqual(["code", "ci"]);
		}
		expect(() => route({ mode: "fix", paths: [] })).toThrow(/unknown mode: fix/);
	});
});

// The browser steps run against `next start` on the local stack (#820): any route that holds
// `playwright` or `screenshot` holds `db:start` before the first of them, whatever the mode.
describe("route: the browser steps bring the local stack", () => {
	const ui = ["apps/web/src/components/pens/Pen.tsx"];
	const browserFirst = (steps) =>
		Math.min(...["playwright", "screenshot"].map((s) => steps.indexOf(s)).filter((i) => i >= 0));

	it.each(["issue", "revise", "conflict"])(
		"%s mode: a UI diff gets db:start before playwright",
		(mode) => {
			const { steps } = route({ mode, paths: ui });
			expect(steps).toEqual(["db:start", ...CODE, "playwright", "screenshot"]);
			expect(steps.indexOf("db:start")).toBeLessThan(browserFirst(steps));
		},
	);

	it("area:ui alone, before the build, gets db:start too", () => {
		expect(route({ mode: "revise", labels: ["area:ui"] }).steps).toEqual([
			"db:start",
			...CODE,
			"playwright",
			"screenshot",
		]);
	});

	it("a route with no browser step and no sim or server path gets no db:start", () => {
		for (const mode of ["issue", "revise", "conflict"]) {
			for (const paths of [["tools/a.py"], ["docs/x.md"], ["scripts/x.sh"]]) {
				expect(route({ mode, paths }).steps).not.toContain("db:start");
			}
		}
	});
});

// `test:related` runs the `db` project too, whose global setup fails without the stack, and a
// `*.db.test.ts` imports the sim, so any packages/sim change pulls it in (#899, the diagnosis on
// #863). The sim row starts the stack rather than narrowing the check.
describe("route: a sim diff brings the local stack for test:related", () => {
	it.each(["issue", "revise", "conflict"])(
		"%s mode: a sim-only diff gets db:start before test:related",
		(mode) => {
			const { steps } = route({ mode, paths: ["packages/sim/src/orders/index.ts"] });
			expect(steps).toEqual(["db:start", ...CODE, "check:task"]);
			expect(steps.indexOf("db:start")).toBeLessThan(steps.indexOf("test:related"));
		},
	);

	it("area:sim alone, before the build, gets db:start too", () => {
		expect(route({ mode: "issue", labels: ["area:sim"] }).steps).toEqual([
			"db:start",
			...CODE,
			"check:task",
		]);
	});
});

describe("missingSteps", () => {
	it("lists the required steps not done, and check:task covers the steps it runs", () => {
		expect(missingSteps(["check:fast", "test:related", "check:task"], ["check:fast"])).toEqual([
			"test:related",
			"check:task",
		]);
		expect(
			missingSteps(["check:fast", "test:related", "format:md", "check:task"], ["check:task"]),
		).toEqual([]);
	});
});

// The CLI, through a throwaway clone whose origin/main is its first commit.
describe("the CLI: route and done", () => {
	let dir;
	afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

	const env = {
		...process.env,
		GIT_AUTHOR_NAME: "t",
		GIT_AUTHOR_EMAIL: "t@example.com",
		GIT_COMMITTER_NAME: "t",
		GIT_COMMITTER_EMAIL: "t@example.com",
		GIT_CONFIG_GLOBAL: "/dev/null",
		GIT_CONFIG_NOSYSTEM: "1",
	};
	const sh = (cmd, args) => spawnSync(cmd, args, { cwd: join(dir, "w"), env, encoding: "utf8" });
	const cli = (...args) => sh("node", [SCRIPT, ...args]);
	const commit = (path) => {
		mkdirSync(join(dir, "w", path, ".."), { recursive: true });
		writeFileSync(join(dir, "w", path), "x\n");
		sh("git", ["add", path]);
		sh("git", ["commit", "-qm", path]);
	};
	const setup = () => {
		dir = mkdtempSync(join(tmpdir(), "factory-route-"));
		spawnSync("git", ["init", "-q", "--bare", "-b", "main", join(dir, "o.git")], { env });
		spawnSync("git", ["clone", "-q", join(dir, "o.git"), join(dir, "w")], { env });
		sh("git", ["commit", "-q", "--allow-empty", "-m", "init"]);
		sh("git", ["push", "-q", "origin", "main"]);
		sh("git", ["switch", "-q", "-c", "708-route"]);
	};

	it("routes the labels before the build, then the diff after it, keeping the labels", () => {
		setup();
		const before = JSON.parse(
			cli("route", "--mode", "issue", "--labels", "chore,area:docs").stdout,
		);
		expect(before).toMatchObject({ mode: "issue", labels: ["chore", "area:docs"], rows: ["docs"] });

		commit("packages/sim/src/x.ts");
		const after = JSON.parse(cli("route").stdout);
		expect(after.rows).toEqual(["code", "docs", "sim"]);
		expect(after.missing).toEqual([
			"db:start",
			"check:fast",
			"test:related",
			"check:task",
			"format:md",
		]);
		expect(after.how["check:task"]).toBe("`pnpm check:task`");
	});

	it("records a step done at HEAD; an added step is reported, a new commit needs the steps again", () => {
		setup();
		commit("tools/a.py");
		expect(cli("done", "check:fast").status).toBe(0);
		expect(cli("done", "lighthouse").status).toBe(0);
		expect(JSON.parse(cli("route").stdout)).toMatchObject({
			missing: ["test:related"],
			added: ["lighthouse"],
		});

		commit("tools/b.py");
		expect(JSON.parse(cli("route").stdout).missing).toEqual(CODE);
	});

	it("skippedSteps (the Stop hook's check) routes the branch's diff with the stored labels", () => {
		setup();
		cli("route", "--labels", "area:docs");
		commit("tools/a.py");
		cli("done", "check:fast");
		const skipped = skippedSteps("708-route", join(dir, "w"));
		expect(skipped).toHaveLength(2);
		expect(skipped[0]).toMatch(
			/required step `test:related` of the route has no record at 708-route's tip/,
		);
		expect(skipped[1]).toMatch(/`format:md`.*factory-route\.mjs done format:md/);
		expect(skippedSteps("no-such-branch", join(dir, "w"))).toEqual([]);
		expect(skippedSteps("708-route", join(dir, "w"), "origin/no-such")).toEqual([
			"can't route 708-route's diff against origin/no-such, so its required steps are unknown: fetch origin/no-such",
		]);
	});

	// #1113: finish.sh asks it of each part of a stack, against the part below.
	it("missing names the steps a stack's part lacks at its tip, from its own diff", () => {
		setup();
		commit("packages/sim/src/x.ts");
		sh("git", ["branch", "708-route-p1"]);
		commit("tools/a.py");
		cli("done", "check:fast");
		const top = cli("missing", "708-route", "708-route-p1");
		expect(top.status).toBe(1);
		expect(top.stdout.trim().split("\n")).toEqual([
			expect.stringMatching(/^required step `test:related` .* at 708-route's tip/),
		]);
		cli("done", "test:related");
		expect(cli("missing", "708-route", "708-route-p1")).toMatchObject({ status: 0, stdout: "" });
		expect(cli("missing", "708-route-p1", "origin/main").stdout).toMatch(/`check:task`/);
		expect(cli("missing", "708-none", "origin/main")).toMatchObject({ status: 2, stdout: "" });
		expect(cli("missing", "708-route").status).toBe(2);
	});

	it("refuses done on a dirty tree, a bad step name, an unknown mode; other labels pass", () => {
		setup();
		commit("tools/a.py");
		writeFileSync(join(dir, "w", "tools/a.py"), "y\n");
		expect(cli("done", "check:fast")).toMatchObject({ status: 2, stderr: /not clean/ });
		expect(JSON.parse(cli("route").stdout).missing).toEqual(CODE);
		expect(cli("done", "--all").status).toBe(2);
		expect(cli("route", "--mode", "fix")).toMatchObject({ status: 2, stderr: /unknown mode/ });
		expect(JSON.parse(cli("route", "--labels", "triage,factory:ready").stdout).rows).toEqual([
			"code",
		]);
	});

	it("refuses a flag value that starts with `-` or holds `..`: none reaches git (#766)", () => {
		setup();
		commit("tools/a.py");
		for (const args of [
			["--base", "--output=out.txt"],
			["--base", "-x"],
			["--base", "../x"],
			["--base", "origin/main..HEAD"],
			["--labels", "-a"],
			["--labels", "a..b"],
		]) {
			expect(cli("route", ...args)).toMatchObject({ status: 2, stderr: /usage/ });
		}
		expect(existsSync(join(dir, "w", "out.txt"))).toBe(false);
		expect(cli("route", "--base", "origin/main").status).toBe(0);
	});

	it("skippedSteps passes its base to git after --end-of-options, never as an option (#766)", () => {
		setup();
		commit("tools/a.py");
		const skipped = skippedSteps("708-route", join(dir, "w"), "--output=out.txt");
		expect(skipped[0]).toMatch(/can't route 708-route's diff against --output=out\.txt/);
		expect(existsSync(join(dir, "w", "out.txt"))).toBe(false);
	});
});
