#!/usr/bin/env node
// factory-route.mjs: the factory's route as code (#708; ADR-0012, section 3, D8 and D15). No model
// picks the route: `route()` maps the run's mode, the issue's type and area labels and the touched
// paths to the steps the run must take and the personas that review it. The agent may add steps,
// never skip one: .claude/hooks/factory-stop-check.mjs refuses a `FACTORY ready` whose branch lacks
// a record of a required step at its tip, routing the branch's own diff again, so the route is
// re-run after the build whatever the agent did.
//
// The rows add up (D15), and a route with a browser step gets `db:start` (NEEDS_STACK, #820). The
// server row adds it itself, and so does the sim row, for test:related's `db` project (#899).
// Each row applies when a touched path matches it, or when the issue carries its area label, so a
// route taken before the build (no paths yet) already holds the labels' rows. Globs, written as
// regexes below:
// - code: any path that isn't docs; no path and no label at all also routes here (more steps
//   rather than fewer)
// - docs: `**/*.md`. Any Markdown, not only a docs-only diff, adds `format:md` (check:fast's
//   format:check reads no Markdown; format:md checks every .md). Markdown under `.claude/`,
//   `.agents/` and `.github/` steers agents and CI, so it takes the code row as well
// - sim: `packages/sim/**`
// - ui: area:ui's globs in .github/labeler.yml: `apps/web/*`, `apps/web/!(src)/**`,
//   `apps/web/src/*` and `apps/web/src/!(server)/**` but no `route.*` file
// - server: `apps/web/src/server/**`, `apps/web/src/app/**/route.{ts,tsx,js}`,
//   `apps/web/src/contract/**` (the API's schemas, shared with the client), `supabase/**`,
//   `apps/web/drizzle.config.json`
// - ci: `.github/**`, `scripts/**`, `.claude/hooks/**` (the factory's own guards, tested by the
//   shell suites)
// Labels: area:docs → docs; area:sim → sim; area:ui → ui; area:api and area:db → server;
// area:ci-cd and area:tools → ci; every area label but area:docs → code too. Type labels, any
// other label (`triage`, `factory:ready`) and the mode add no row yet: D15 has none for them. An
// unknown mode is refused.
//
// CLI, run from the work tree. The record lives in the git folder (`git rev-parse --git-path
// factory-route.json`), so it never dirties the tree and each worktree has its own: `.git/` in the
// main checkout, `.git/worktrees/<name>/` in a linked worktree. Commands:
//   factory-route.mjs route [--mode <issue|revise|conflict>] [--labels a,b] [--base origin/main]
//     stores the mode and labels (labels only ever add up), routes the diff from <base> plus
//     uncommitted and untracked paths, and prints the route as JSON: rows, steps, personas,
//     `missing` (required, not done at HEAD), `added` (done at HEAD, not required) and `how`.
//   factory-route.mjs done <step>
//     records <step> as done at HEAD, on a clean tree only, so it holds for what is committed.
//     Any step name may be recorded: an added step is reported, never refused.
//   factory-route.mjs missing <branch> <base>
//     for scripts/factory/finish.sh: one line per required step <branch>'s tip has no record of,
//     its diff read from <base>, the part below in a stack (#1113). Exit 1 when it prints any.
// Exit codes: 0 done, 1 steps missing (`missing` only), 2 refused (bad arguments, not a git work
// tree, a dirty tree on `done`).
// Tests: .github/scripts/tests/factory-route.test.mjs; the hook's in factory-stop-check.test.sh.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

import { isMain } from "./diff.mjs";

const MODES = ["issue", "revise", "conflict"];
const RECORD = "factory-route.json";
const STEP_NAME = /^[a-z0-9][a-z0-9:._-]{0,63}$/;

// What each step is, in the order a run takes them.
const HOW = {
	"db:start": "`pnpm db:start`, the local stack, before the tests that need it",
	"check:fast": "`pnpm check:fast`",
	"test:related": "`pnpm test:related`",
	"check:task": "`pnpm check:task`",
	"format:md": "`pnpm format:md`",
	"db:check": "`pnpm db:check`",
	"test:acceptance": "`pnpm test:acceptance`, read-only: never edit tests/acceptance/",
	playwright:
		"`pnpm db:reset`, `pnpm db:env` and `pnpm build:stack` on the stack `db:start` started, then `pnpm --filter @sunny-pastures/web exec playwright test` in Chromium (apps/web/playwright.config.mts)",
	screenshot: "a Playwright Chromium screenshot of the changed UI, as visual proof in the PR",
	"workflow-lint": "actionlint 1.7.12 with shellcheck over .github/, as `ci / workflows` runs it",
	"scripts-tests":
		"`pnpm exec vitest run .github/scripts/tests` and `bash .github/scripts/shell-suites.sh`",
};
const STEPS = Object.keys(HOW);
const PERSONAS = [
	"code-reviewer",
	"test-engineer",
	"security-auditor",
	"accessibility-auditor",
	"web-performance-auditor",
];
// The browser steps run against `next start` on the local stack, so a route holding either one
// holds `db:start` too, ordered before them by STEPS, in every mode (#820: a UI revise run stopped
// at `playwright` with no stack). One rule over the steps rather than a row edit, so a later row
// that adds a browser step gets the stack as well.
const NEEDS_STACK = ["playwright", "screenshot"];
// A step another step runs in full (package.json): check:task runs these three.
const COVERS = { "check:task": ["check:fast", "test:related", "format:md"] };

// D15, one entry per row: the paths and labels that apply it, and what it adds.
const ROWS = {
	code: { steps: ["check:fast", "test:related"], personas: ["code-reviewer"] },
	docs: { steps: ["format:md"], personas: ["code-reviewer"] },
	// `test:related` runs the `db` project, which needs the stack, and a `*.db.test.ts` imports the
	// sim, so a sim-only diff starts it too (#899; the narrower check would weaken a required one).
	sim: { steps: ["db:start", "check:task"], personas: ["test-engineer"] },
	ui: {
		steps: ["playwright", "screenshot"],
		personas: ["accessibility-auditor", "web-performance-auditor"],
	},
	server: {
		steps: ["db:start", "db:check", "test:acceptance"],
		personas: ["security-auditor", "test-engineer"],
	},
	ci: { steps: ["workflow-lint", "scripts-tests"], personas: ["security-auditor"] },
};
const PATH_ROWS = [
	["sim", /^packages\/sim\//],
	[
		"ui",
		/^apps\/web\/(?:[^/]+|(?!src\/)[^/]+\/.+|src\/[^/]+|src\/(?!server\/)[^/]+\/(?:.+\/)?(?!route\.)[^/]+)$/,
	],
	[
		"server",
		/^(?:apps\/web\/src\/(?:server|contract)\/|apps\/web\/src\/app\/(?:.+\/)?route\.(?:ts|tsx|js)$|supabase\/|apps\/web\/drizzle\.config\.json$)/,
	],
	["ci", /^(?:\.github\/|scripts\/|\.claude\/hooks\/)/],
];
const LABEL_ROWS = {
	"area:docs": ["docs"],
	"area:sim": ["code", "sim"],
	"area:ui": ["code", "ui"],
	"area:api": ["code", "server"],
	"area:db": ["code", "server"],
	"area:ci-cd": ["code", "ci"],
	"area:tools": ["code", "ci"],
};
const isMarkdown = (path) => /\.md$/i.test(path);
const isSteering = (path) => /^\.(?:claude|agents|github)\//.test(path);

/**
 * The route: `{ rows, steps, personas }`, each in a fixed order. Throws on a mode it doesn't know,
 * so a typo can't route as something else; other labels than type and area ones are ignored.
 */
export function route({ mode = "issue", labels = [], paths = [] }) {
	if (!MODES.includes(mode))
		throw new Error(`unknown mode: ${String(mode)} (one of ${MODES.join(", ")})`);

	const rows = new Set(labels.flatMap((l) => LABEL_ROWS[l] ?? []));
	for (const path of paths) {
		if (isMarkdown(path)) rows.add("docs");
		if (!isMarkdown(path) || isSteering(path)) rows.add("code");
		for (const [row, re] of PATH_ROWS) if (re.test(path)) rows.add(row);
	}
	if (rows.size === 0) rows.add("code");

	const picked = Object.keys(ROWS).filter((r) => rows.has(r));
	const steps = new Set(picked.flatMap((r) => ROWS[r].steps));
	if (NEEDS_STACK.some((s) => steps.has(s))) steps.add("db:start");
	const personas = new Set(picked.flatMap((r) => ROWS[r].personas));
	return {
		rows: picked,
		steps: STEPS.filter((s) => steps.has(s)),
		personas: PERSONAS.filter((p) => personas.has(p)),
	};
}

/** The required steps with no record among `done` (step names), counting what a done step covers. */
export function missingSteps(required, done) {
	const covered = new Set(done.flatMap((s) => [s, ...(COVERS[s] ?? [])]));
	return required.filter((s) => !covered.has(s));
}

/**
 * For the Stop hook: one sentence per required step that the branch's route needs and the record
 * lacks at the branch's tip. The route is taken from the branch's diff against `base` and the
 * labels and mode the run stored; with no record, from the diff alone.
 */
export function skippedSteps(branch, cwd, base = "origin/main") {
	const tip = git(["rev-parse", "-q", "--verify", `refs/heads/${branch}^{commit}`], cwd);
	const diff =
		tip === null
			? null
			: git(
					["diff", "--name-only", "--no-renames", "-z", "--end-of-options", `${base}...${tip}`],
					cwd,
				);
	if (tip === null) return [];
	if (diff === null) {
		return [
			`can't route ${branch}'s diff against ${base}, so its required steps are unknown: fetch ${base}`,
		];
	}

	const record = readRecord(recordPath(cwd));
	const paths = diff.split("\0").filter(Boolean);
	const required = route({ mode: record.mode, labels: record.labels, paths }).steps;
	const done = record.done.filter((d) => d.head === tip).map((d) => d.step);
	return missingSteps(required, done).map(
		(s) =>
			`required step \`${s}\` of the route has no record at ${branch}'s tip ${tip.slice(0, 12)}: run ${HOW[s]}, then \`node .github/scripts/factory-route.mjs done ${s}\``,
	);
}

/** The run's record; an empty one when there is none or it can't be read. */
function readRecord(file) {
	const empty = { mode: "issue", labels: [], done: [] };
	if (file === null) return empty;
	try {
		const r = JSON.parse(readFileSync(file, "utf8"));
		return {
			mode: MODES.includes(r.mode) ? r.mode : "issue",
			labels: Array.isArray(r.labels) ? r.labels.filter((l) => typeof l === "string") : [],
			done: Array.isArray(r.done)
				? r.done.filter((d) => typeof d?.step === "string" && typeof d?.head === "string")
				: [],
		};
	} catch {
		return empty;
	}
}

/** Where the run's record lives: in the git folder, one per worktree; null outside a work tree. */
function recordPath(cwd) {
	return git(["rev-parse", "--path-format=absolute", "--git-path", RECORD], cwd);
}

/** stdout without its trailing newline; null when git fails. */
function git(args, cwd) {
	try {
		return execFileSync("git", args, {
			cwd,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trimEnd();
	} catch {
		return null;
	}
}

function main(argv) {
	const cwd = process.cwd();
	const file = recordPath(cwd);
	const head = git(["rev-parse", "-q", "--verify", "HEAD^{commit}"], cwd);
	if (file === null || head === null) return refuse("not a git work tree with a commit");

	const [command, ...rest] = argv;
	const run = { cwd, file, head, record: readRecord(file) };
	if (command === "done") return markDone(run, rest);
	if (command === "route") return printRoute(run, rest);
	if (command === "missing") return printMissing(cwd, rest);
	return refuse("usage: factory-route.mjs route|done|missing ...");
}

function printMissing(cwd, args) {
	const [branch, base] = args;
	if (args.length !== 2) return refuse("usage: factory-route.mjs missing <branch> <base>");
	// skippedSteps reads a branch it can't find as nothing to check; here it is an error.
	if (git(["rev-parse", "-q", "--verify", `refs/heads/${branch}^{commit}`], cwd) === null) {
		return refuse(`no branch ${branch}`);
	}

	const lines = skippedSteps(branch, cwd, base);
	for (const line of lines) console.log(line);
	return lines.length === 0 ? 0 : 1;
}

function markDone({ cwd, file, head, record }, args) {
	const [step] = args;
	if (args.length !== 1 || !STEP_NAME.test(step))
		return refuse("usage: factory-route.mjs done <step>");
	if (git(["status", "--porcelain"], cwd) !== "") {
		return refuse("the tree is not clean: record a step only on what is committed");
	}
	record.done.push({ step, head });
	writeRecord(file, record);
	console.log(`factory-route: ${step} done at ${head.slice(0, 12)}`);
	return 0;
}

function printRoute({ cwd, file, head, record }, args) {
	const flags = parseFlags(args);
	if (flags === null)
		return refuse("usage: factory-route.mjs route [--mode m] [--labels a,b] [--base ref]");
	record.mode = flags.mode ?? record.mode;
	record.labels = [...new Set([...record.labels, ...(flags.labels ?? [])])];
	if (!MODES.includes(record.mode)) return refuse(`unknown mode: ${record.mode}`);

	const base = flags.base ?? "origin/main";
	const paths = touchedPaths(base, cwd);
	if (paths === null) return refuse(`can't diff against ${base}: fetch it first`);
	const result = route({ mode: record.mode, labels: record.labels, paths });
	writeRecord(file, record);

	const done = record.done.filter((d) => d.head === head).map((d) => d.step);
	const missing = missingSteps(result.steps, done);
	const added = [...new Set(done)].filter((s) => !result.steps.includes(s));
	const how = Object.fromEntries(result.steps.map((s) => [s, HOW[s]]));
	const out = { mode: record.mode, labels: record.labels, ...result, missing, added, how };
	console.log(JSON.stringify(out, null, "\t"));
	return 0;
}

function writeRecord(file, record) {
	writeFileSync(file, `${JSON.stringify(record, null, "\t")}\n`);
}

function parseFlags(args) {
	const flags = {};
	for (let i = 0; i < args.length; i += 2) {
		const [name, value] = [args[i], args[i + 1]];
		// A value never reaches git as an option, nor steps out with `..` (#766; the self-edit guard's
		// route_val and scripts/factory/stack-up.sh check the same).
		if (value === undefined || value.startsWith("-") || value.includes("..")) return null;
		if (name === "--mode") flags.mode = value;
		else if (name === "--labels")
			flags.labels = value
				.split(",")
				.map((l) => l.trim())
				.filter(Boolean);
		else if (name === "--base") flags.base = value;
		else return null;
	}
	return flags;
}

/** The diff from the merge base with `base`, plus uncommitted and untracked paths; null when it can't be read. */
function touchedPaths(base, cwd) {
	const committed = git(
		["diff", "--name-only", "--no-renames", "-z", "--end-of-options", `${base}...HEAD`],
		cwd,
	);
	const status = git(["status", "--porcelain", "--no-renames", "-z", "--untracked-files=all"], cwd);
	if (committed === null || status === null) return null;

	const local = status
		.split("\0")
		.filter(Boolean)
		.map((l) => l.slice(3));
	return [...new Set([...committed.split("\0").filter(Boolean), ...local])];
}

function refuse(message) {
	console.error(`factory-route: ${message}`);
	return 2;
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
