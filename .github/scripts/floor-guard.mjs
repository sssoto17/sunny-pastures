#!/usr/bin/env node
// floor-guard.mjs: diff-scoped enforcement of the CONSTRAINTS.md floor (`guard / floor`, #40).
// Adapted from .agents/skills/constraint-driven-development/references/floor-guard.md; the
// contract is the reference's:
//   - input: the diff from the merge base to the working tree, plus untracked files;
//   - exit codes: 0 clean, 1 floor violation, 2 could not run (a 2 never reads as clean);
//   - it reports the rule and the location, never the matched text;
//   - tightening is silent, loosening is loud: silent means no finding.
// One addition (#122): when CONSTRAINTS.md changes, the change report quotes every changed rule,
// tightenings included, old and new, with the edit marked, in the log, the job summary
// ($GITHUB_STEP_SUMMARY) and warning annotations, and the guard no longer logs `clean`. It quotes
// only CONSTRAINTS.md, a prose file, never code, with key-like text redacted. A possible carve-out
// (a narrowing word, a negation, a new clause, comment, footnote or rule, a rule moved to another
// list) is marked there, `warning [rule-narrowed]` for a strong signal and `note [check]` for a
// weak one: for the admin's merge review, never a failure (admin, 9 Nov; ADR-0004). It also names
// each spent Exceptions row, a row in the merge base's table, as a warning, never a failure (#271).
//
// Usage: node .github/scripts/floor-guard.mjs [--base <ref>]   (default base: origin/main)
// FLOOR_GUARD_TODAY=YYYY-MM-DD overrides today's date, for tests; it's ignored in CI.
//
// A weakened bar (silenced checker, easier test, moved threshold, loosened tool config) passes
// only when the same PR adds an Exceptions row to CONSTRAINTS.md whose Rule names the finding and
// whose Path, one file or one folder, covers the file. Unfinished work and invalid, too broad or
// expired exceptions always fail, and so does a second `## Exceptions` heading.
//
// Modules (#530; ADR-0004, "The guard's modules"): this file is the entry point and the facade. It
// holds `main`, `guard`, one function per check family, every pattern that spells out a
// suppression, a stub or a run count, and every verdict that names a waivable finding. The
// modules in floor-guard/ hold the rest and emit no waivable finding: CI runs the base branch's
// copy of this file, whose SELF exempts only this file, and the guard's tests read this file's
// source for the waivable names. CI checks out the whole base branch, so the modules come from
// it too.
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";

import { baseArg, CannotRun, enterRepo, git, isMain, oldContent, readChange } from "./diff.mjs";
import { MAX_ANNOTATIONS } from "./floor-guard/annotations.mjs";
import { changeReport, contextOf } from "./floor-guard/change-report.mjs";
import { codeLines } from "./floor-guard/code-text.mjs";
import {
	configLoosening,
	isProse,
	PRETTIER_CONFIG,
	withoutFormatting,
} from "./floor-guard/config-loosening.mjs";
import {
	exceptionReview,
	isConstraints,
	isExceptionId,
	parseDate,
} from "./floor-guard/exceptions.mjs";
import { scriptChecks } from "./floor-guard/package-scripts.mjs";
import {
	cellOf,
	listed,
	narrowingLabels,
	newClauses,
	numbersOf,
	proseClauses,
	ruleNumbers,
	similarity,
	stages,
	WEAKER_SEVERITY,
} from "./floor-guard/rule-text.mjs";
import { parseRules } from "./floor-guard/rules.mjs";
import { vendoredFolders } from "./floor-guard/vendored.mjs";
import {
	backsRequired,
	CHECK_TABLE,
	GUARDED_JOBS,
	jobOf,
	requiredChecks,
} from "./floor-guard/workflow-jobs.mjs";

// The guard's tests import these from here, as before the split (#530).
export { enclosingKey } from "./floor-guard/config-loosening.mjs";
export { globToRegExp, parseDate, WAIVABLE } from "./floor-guard/exceptions.mjs";
export { GUARDED_JOBS, requiredChecks } from "./floor-guard/workflow-jobs.mjs";

// This file and its tests spell out the suppression and stub patterns, so those two scans skip
// them; every other check still applies. CI runs the base branch's copy of this guard (ci.yml,
// `guard / floor`), so a PR can't switch it off by editing it.
const SELF = new Set([
	".github/scripts/floor-guard.mjs",
	".github/scripts/tests/floor-guard.test.mjs",
]);
// A workflow line that runs a check: removing it, or letting the job fail quietly, weakens the bar.
const WORKFLOW = /^\.github\/(workflows|actions)\/.+\.ya?ml$/;
// Each required job's command, one-line or inside a `run: |` block, matches here: the real
// workflows' tests (floor-guard-commands.test.mjs, #533) fail on a required job without one.
export const CHECK_STEP =
	/floor-guard\.mjs|stack-base-guard\.mjs|code-owned-guard\.mjs|acceptance-guard\.mjs|pr-body-guard\.mjs|coverage-gate\.mjs|audit-changed\.mjs|shell-suites\.sh|playwright-pin\.sh|pnpm (typecheck|lint|test|dupes|format:check|format:md|db:check|determinism|boundaries|bench|audit)\b|\baudit:changed\b|\bfallow audit\b|\bplaywright test\b|\bgitleaks (git|detect)\b|\bsemgrep (scan|ci)\b|\bpnpm --filter \S+ build\b|SKIP \(root\)|SIM_PROPERTY_RUNS/;

// CONSTRAINTS.md, Floor: the suppression comments.
const SUPPRESSIONS =
	/@ts-ignore|@ts-nocheck|@ts-expect-error|eslint-disable|istanbul ignore|c8 ignore|v8 ignore|Stryker disable|nosemgrep|gitleaks:allow|fallow-(?:ignore|override)[\w-]*|#\s*noqa|#\s*type:\s*ignore/;
const SKIPS = /\.(skip|only|todo|skipIf|runIf)\b|\b(xit|xtest|xdescribe|fit|fdescribe)\s*\(/;
// Unfinished work. Since #135 its code patterns (a not-implemented stub, an empty or comment-only
// `catch`, a rejection handler that does nothing) are ESLint rules on the syntax tree
// (eslint.config.mjs, FLOOR_SYNTAX), and the guard keeps them on: a directive that switches one off
// is unfinished work too, so it can't be waived any more than the stub it hides. A TODO stays here,
// since it can stand in for the work in any file, ESLint's or not (ADR-0004).
const TODO = /\bTODO\b/;
// The rules that hold unfinished work and property runs, by the names a directive uses.
const FLOOR_RULES =
	/(?:^|[\s,"'{])(?:no-empty|no-empty-function|@typescript-eslint\/no-empty-function|no-restricted-syntax|no-warning-comments)(?=[\s,:"'*]|$)/;
// `eslint-disable`, `-line` or `-next-line`, and the rule list after it (empty: every rule).
const ESLINT_DISABLE = /eslint-disable(?:-next-line|-line)?(?![\w-])([^\n]*)/;
// An inline config, `/* eslint rule: value */`, which turns a rule off or replaces its options. It
// starts with a rule name (quoted, or in braces, too) and a colon, so prose about ESLint isn't one.
const INLINE_CONFIG = /\/\*\s*eslint\s+\{?\s*["']?[@\w][\w@/-]*["']?\s*:(?:[^*]|\*(?!\/))*/;
const switchesOffFloor = (text) => {
	const disable = ESLINT_DISABLE.exec(text);
	const rules = disable?.[1].split(/\*\/|\s--\s/)[0].trim();
	const inline = INLINE_CONFIG.exec(text)?.[0];
	return Boolean(
		(disable && (rules === "" || FLOOR_RULES.test(rules))) || (inline && FLOOR_RULES.test(inline)),
	);
};
const ASSERTION = /\b(expect|assert)\b/;
const ASSERTIONS = /\b(expect|assert)\b/g;
const RUN_COUNT = /\b(numRuns|SIM_PROPERTY_RUNS)\b(?:\D{0,20}?(\d+))?/;
// A line of JS or TS without its comments.
const stripComments = (t) => t.replace(/\/\*(?:(?!\*\/).)*(?:\*\/|$)/g, " ").replace(/\/\/.*$/, "");
// A property-test run count on a line of code: its key, and its value, or null when it comes from
// a variable (review of #133). Comments neither hold a count nor hide one.
const runCount = (t) => {
	const m = RUN_COUNT.exec(stripComments(t));
	return m ? { key: m[1], n: m[2] === undefined ? null : Number(m[2]) } : null;
};
const isTest = (f) => /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(__tests__|tests)\//.test(f);

// Pairs each old number with a new one of the same direction: the same unit first, in order, and
// only then the next unused one, so a rewording that changes the unit still pairs. A new number
// added in front ("under 10 files or 800 changed lines") can't take an old one's place (#99).
const compareNumbers = (was, now) => {
	const capped = was.some((x) => x.dir);
	for (const dir of ["min", "max", null]) {
		const verdict = compareDirection(
			was.filter((x) => x.dir === dir),
			now.filter((x) => x.dir === dir),
			dir,
			capped,
		);
		if (verdict) return verdict;
	}
	return null;
};
// Whether a new value `n` loosens an old value `o` of direction `dir`: any change, without one.
const loosensIn = (dir) => (o, n) =>
	n !== o && (dir === "min" ? n < o : dir === "max" ? n > o : true);
// The verdict for one direction's numbers (`min`, `max`, or none), or null. `capped`: the old rule
// had a cap or a floor.
const compareDirection = (before, after, dir, capped) => {
	const used = new Set();
	const loosens = loosensIn(dir);
	const loosened = dir ? "threshold-loosened" : "threshold-changed";
	const paired = pairByUnit(before, after, dir, used);
	if (paired.pairs.some(([b, n]) => loosens(b.n, n.n))) return loosened;
	// An old number with no new one of its unit pairs with the next unused one. Across two named
	// units it now counts something else, so it can't be judged by size ("30 days" becoming "30
	// weeks", review of #133).
	for (const b of paired.unpaired) {
		const n = after.find((x) => !used.has(x));
		if (!n) return "threshold-removed";
		used.add(n);
		if (b.unit && n.unit && n.unit !== b.unit) return "threshold-changed";
		if (loosens(b.n, n.n)) return loosened;
	}
	const left = after.filter((x) => !used.has(x));
	// A new number with no direction in a rule that had a cap or a floor can't be judged, so it's a
	// change ("400 changed lines; 900 for docs", #99's own fallback, independent review of #133).
	if (!dir && capped && left.some((x) => x.via !== "and")) return "threshold-changed";
	return dir && before.length ? leftoverVerdict(before, left, dir) : null;
};
// Within one unit, old and new are compared as sorted lists, so reordering a rule's numbers isn't a
// change ("LCP ≤ 2500 ms, …, TBT ≤ 200 ms", independent review of #133). Caps pair smallest first
// and floors largest first, so the extra new numbers, the loosest, are left over for the check
// below. Returns the pairs up to the first one that loosens, in order, and the old numbers left
// without a new one of their unit; marks each new number it pairs in `used`.
const pairByUnit = (before, after, dir, used) => {
	const order = (a, b) => (dir === "min" ? b.n - a.n : a.n - b.n);
	const loosens = loosensIn(dir);
	const pairs = [];
	const unpaired = [];
	for (const unit of new Set(before.map((b) => b.unit))) {
		const olds = before.filter((b) => b.unit === unit).sort(order);
		const news = after.filter((x) => !used.has(x) && x.unit === unit).sort(order);
		for (const [i, b] of olds.entries()) {
			const n = news[i];
			if (!n) {
				unpaired.push(b);
				continue;
			}
			used.add(n);
			pairs.push([b, n]);
			if (loosens(b.n, n.n)) return { pairs, unpaired };
		}
	}
	return { pairs, unpaired };
};
// A new number left over in a capped rule is compared only with old numbers of its own unit: looser
// than all of them is a loosening ("10 changed files or 800 lines" for "400 changed lines"). A cap
// in a unit the rule didn't use ("≤ 50 ms or 5 s") can't be compared, and a new "or" may let either
// cap pass, so it counts as a loosening too (security review of #99). Joined with "and", it's a
// second cap that must also hold, which tightens (review of #133).
const leftoverVerdict = (before, left, dir) => {
	for (const x of left) {
		const same = before.filter((b) => b.unit === x.unit).map((b) => b.n);
		if (!same.length && x.via !== "and") return "threshold-loosened";
		if (!same.length) continue;
		if (dir === "max" ? x.n > Math.max(...same) : x.n < Math.min(...same))
			return "threshold-loosened";
	}
	return null;
};

// The verdict for one rule that changed, or null when it only got stricter or was reworded
// without dropping a number, a listed item, a stage or a severity.
const compareRule = (old, now) => {
	// A ratchet's "Today" cell is judged on its own below: "not yet" → a number is its first value.
	const verdict = compareNumbers(ruleNumbers(old), ruleNumbers(now));
	if (verdict) return verdict;
	if (old.kind === "row" && cellOf(old, "today") !== null) {
		const was = numbersOf(cellOf(old, "today"))[0];
		const is = numbersOf(cellOf(now, "today") ?? "")[0];
		const grows = /grow|exceed/i.test(cellOf(now, "direction") ?? "");
		if (was && !is) return "threshold-removed";
		if (was && is && (grows ? is.n > was.n : is.n < was.n)) return "threshold-loosened";
	}
	if (WEAKER_SEVERITY.test(now.text) && !WEAKER_SEVERITY.test(old.text)) return "severity-dropped";
	const nowStages = stages(now.text);
	if ([...stages(old.text)].some((s) => !nowStages.has(s))) return "stage-moved";
	const nowListed = listed(now);
	if ([...listed(old)].some((x) => !nowListed.has(x))) return "rule-narrowed";
	return null;
};

// A ratchet's first value (#302's proposed issue 1, #309): its "Today" cell going from "not yet" to
// a number drops no negation from the rule, so the old text is compared without that "not yet".
const firstValue = (old, now) => {
	const today = cellOf(old, "today");
	if (today === null || !/^\W*not yet\b/i.test(today) || !numbersOf(cellOf(now, "today") ?? "")[0])
		return old.text;
	return old.text.replace(today, today.replace(/\bnot yet\b/i, ""));
};

const keyOf = (r) =>
	r.key ??
	`${r.kind === "item" ? "list item" : r.kind === "row" ? "row" : "paragraph"} in "${r.section}"`;

// Compares CONSTRAINTS.md at the merge base with the working tree. Returns the findings, and every
// rule that changed, moved, was removed or was added, and every other changed line, for the change
// report (#122). `narrows` lists why a change may carve out an exception (narrowingLabels, new
// clauses, a new rule, a move to another list).
const constraintsFindings = (f, mergeBase) => {
	const out = [];
	const changes = [];
	const before = parseRules(oldContent(mergeBase, f.oldPath ?? f.path) ?? []);
	const after = parseRules(readFileSync(f.path, "utf8").split("\n"));
	const isException = (r) => r.kind === "row" && (isExceptionId(r.key) || r.key === "_none_");
	const taken = new Set();
	const unchanged = new Map(); // after rule → the old rule with the same section and text
	// Pair unchanged rules first, so a changed rule can't pair with one of them.
	const pending = before.filter((old) => {
		const same = after.find(
			(r) => !taken.has(r) && r.section === old.section && r.text === old.text,
		);
		if (same) {
			taken.add(same);
			unchanged.set(same, old);
		}
		return !same;
	});
	for (const old of pending) {
		const key = keyOf(old);
		// Dropping an exception, or the table's `_none_` placeholder, tightens: no finding, but reported.
		if (isException(old)) {
			changes.push({ kind: "removed", old, key, narrows: [] });
			continue;
		}
		const candidates = after.filter(
			(r) => !taken.has(r) && r.kind === old.kind && r.section === old.section,
		);
		// Same key first; otherwise the most similar rule of the same kind (a reworded paragraph, an
		// item without a label, or one whose label changed).
		let now = old.key === null ? undefined : candidates.find((r) => r.key === old.key);
		if (!now) {
			let best = 0.5;
			for (const r of candidates) {
				const s = similarity(old.text, r.text);
				if (s >= best) [best, now] = [s, r];
			}
		}
		if (!now) {
			out.push({ rule: "rule-removed", line: `${old.line} (old)`, key });
			changes.push({ kind: "removed", old, key, narrows: [] });
			continue;
		}
		taken.add(now);
		const clauses =
			now.kind === "row"
				? newClauses(old, now).length && "adds a clause to a list cell"
				: proseClauses(old.text, now.text).length && "adds a clause";
		changes.push({
			kind: "changed",
			old,
			now,
			key,
			narrows: [...narrowingLabels(firstValue(old, now), now.text), ...(clauses ? [clauses] : [])],
		});
		const verdict = compareRule(old, now);
		if (verdict) out.push({ rule: verdict, line: now.line, key });
	}
	// A new rule has no old text to lose items from, but it can be a carve-out on its own.
	for (const r of after) {
		if (taken.has(r)) continue;
		changes.push({
			kind: "added",
			now: r,
			key: keyOf(r),
			narrows: isException(r) ? [] : ["adds a rule", ...narrowingLabels("", r.text)],
		});
	}
	// Every other changed line. A line outside any rule (a heading, a table header, an HTML comment,
	// a fence) holds nothing the guard can compare, but it can still tell an agent something. A line
	// of a rule whose text didn't change means the rule moved, perhaps into another list.
	const ruleAt = (rules, n) => rules.find((r) => r.line <= n && n <= r.end);
	const at = (c, side) => (c[side] ? [c[side].line, c[side].end ?? c[side].line] : null);
	const reported = (side, n) =>
		changes.some((c) => at(c, side) && at(c, side)[0] <= n && n <= at(c, side)[1]);
	const moves = new Set();
	for (const a of f.added) {
		if (!a.text.trim() || reported("now", a.line)) continue;
		const r = ruleAt(after, a.line);
		if (r && unchanged.has(r)) moves.add(r);
		else if (!r)
			changes.push({
				kind: "other",
				now: { line: a.line, text: a.text },
				narrows: ["adds text outside the rules", ...narrowingLabels("", a.text)],
			});
	}
	for (const d of f.removed) {
		if (!d.text.trim() || reported("old", d.line)) continue;
		const old = ruleAt(before, d.line);
		const now = old && [...unchanged].find(([, o]) => o === old)?.[0];
		if (now) moves.add(now);
		else if (!old)
			changes.push({ kind: "other", old: { line: d.line, text: d.text }, narrows: [] });
	}
	for (const now of moves) {
		const old = unchanged.get(now);
		const from = contextOf(before, old);
		const to = contextOf(after, now);
		changes.push({
			kind: "moved",
			old,
			now,
			key: keyOf(now),
			from,
			to,
			narrows: from === to ? [] : [`moves from "${from}" to "${to}"`],
		});
	}
	changes.sort((a, b) => (a.now ?? a.old).line - (b.now ?? b.old).line);
	return { findings: out, changes };
};

// The required checks at the merge base and in this PR, so a check dropped from the table in the
// same PR still counts. None found: every job counts as backing one, as before #308.
const requiredCheckSet = (changes, mergeBase, notices) => {
	const checks = [
		...requiredChecks(oldContent(mergeBase, CHECK_TABLE) ?? []),
		...(existsSync(CHECK_TABLE)
			? requiredChecks(readFileSync(CHECK_TABLE, "utf8").split("\n"))
			: []),
	];
	const required = checks.length ? new Set(checks) : null;
	if (!required && changes.some((f) => WORKFLOW.test(f.path)))
		notices.push(`no check-name table in ${CHECK_TABLE}, so every workflow job counts as required`);
	return required;
};

// Each check family below reads one changed file and reports what it finds through `ctx.weak`
// (waivable) or `ctx.always`. `ctx` also holds the merge base, the required checks, whether the PR
// is Dependabot's, and the CONSTRAINTS.md rule changes for the change report.

const deletedChecks = (f, { mergeBase, weak }) => {
	if (isTest(f.path)) weak("test-deleted", f.path, "file");
	else if (PRETTIER_CONFIG.test(basename(f.path))) weak("config-loosened", f.path, "file");
	// A deleted config that held a run count takes it with it (review of #133).
	else if ((oldContent(mergeBase, f.path) ?? []).some(runCount))
		weak("property-runs-cut", f.path, "file");
};

// Prettier's settings, wherever they live (#125; security reviews of #147). A Prettier config
// moved anywhere, even to a name the guard skips or a folder where it applies to fewer
// files, counts; and so do a prettier key in package.yaml and a new or changed
// .editorconfig, which Prettier also reads. Checked before prose files are skipped.
const prettierSettingsChecks = (f, { weak }) => {
	if (
		f.oldPath &&
		f.oldPath !== f.path &&
		(PRETTIER_CONFIG.test(basename(f.oldPath)) || PRETTIER_CONFIG.test(basename(f.path)))
	)
		weak("config-loosened", f.path, "file");
	// Any added line naming prettier, so a quoted, flow or explicit key can't slip past a line
	// match (security review of #148). The floor job has no YAML parser, and the repo has no
	// package.yaml, so the broad match costs nothing.
	if (basename(f.path) === "package.yaml")
		for (const a of f.added) if (/prettier/i.test(a.text)) weak("config-loosened", f.path, a.line);
	if (basename(f.path) === ".editorconfig" && f.added.length > 0)
		weak("config-loosened", f.path, f.status === "added" ? "file" : f.added[0].line);
};

const constraintsChecks = (f, { mergeBase, weak, ruleChanges }) => {
	const result = constraintsFindings(f, mergeBase);
	for (const c of result.findings) weak(c.rule, f.path, c.line, c.key);
	ruleChanges.push(...result.changes);
};

const lineChecks = (f, { weak, always }) => {
	for (const { line, text } of f.added) {
		// Only the suppression and stub scans skip the guard's own files (see SELF).
		if (!SELF.has(f.path)) {
			if (SUPPRESSIONS.test(text) || INLINE_CONFIG.test(text))
				weak("silenced-checker", f.path, line);
			if (TODO.test(text) || switchesOffFloor(text)) always("unfinished-work", f.path, line);
		}
		if (isTest(f.path) && SKIPS.test(text)) weak("test-made-easier", f.path, line);
	}
};

// The removed side counts every line as written, comments and strings too, so the guard catches
// all it did before; the added side counts code only, so an assertion turned into a comment no
// longer stands in for itself (#531). A file that can't be scanned counts as written.
const assertionChecks = (f, { weak }) => {
	const count = (ls, code) =>
		ls.reduce((n, l) => n + ((code?.[l.line - 1] ?? l.text).match(ASSERTIONS)?.length ?? 0), 0);
	const code = codeLines(readFileSync(f.path, "utf8"));
	if (count(f.removed) > count(f.added, code))
		weak(
			"assertion-removed",
			f.path,
			`${f.removed.find((l) => ASSERTION.test(l.text))?.line} (old)`,
		);
};

const packageJsonChecks = (f, { mergeBase, weak }) => {
	if (f.status !== "added") for (const line of scriptChecks(f)) weak("check-removed", f.path, line);
	// A top-level "prettier" key in any package.json takes over from .prettierrc for its folder
	// (#125, security review of #147).
	const key = (text) => {
		try {
			return JSON.stringify(JSON.parse(text).prettier ?? null);
		} catch {
			return null;
		}
	};
	const now = readFileSync(f.path, "utf8");
	const was =
		f.status === "added"
			? "null"
			: key((oldContent(mergeBase, f.oldPath ?? f.path) ?? []).join("\n"));
	if (key(now) !== "null" && key(now) !== was)
		weak(
			"config-loosened",
			f.path,
			f.added.find((a) => /^\s*"prettier"\s*:\s*[{"[]/.test(a.text))?.line ?? "file",
		);
};

// A `uses:` line that only moves the same action to another full commit SHA (Dependabot's weekly
// bump, #69) counts as kept on both sides (#99). Another action, or a tag instead of a SHA, is
// still a change.
const pinnedAction = (t) =>
	/^\s*-?\s*uses:\s*([\w.-]+\/[\w./-]+)@[0-9a-f]{40}\s*(#.*)?$/.exec(t)?.[1] ?? null;
// Dependabot's PRs only (security review of #133): any 40-hex SHA can be an imposter commit from a
// fork, served under the original repo's name. GITHUB_ACTOR is set by the runner. Bumps pair within
// one job, and a job counts as bumped for an action only when it removes and adds the same number of
// its `uses:` lines (review of #133: pairing across the whole file let a bump in one job hide a step
// deleted from, or added to, the floor job).
const bumpKey = (lines, l) =>
	pinnedAction(l.text) ? `${jobOf(lines, l.line)}|${pinnedAction(l.text)}` : null;
const bumpedPins = (f, before, now, dependabot) => {
	if (!dependabot) return new Set();
	const tally = (ls, lines) =>
		ls.reduce(
			(m, l) =>
				bumpKey(lines, l) ? m.set(bumpKey(lines, l), (m.get(bumpKey(lines, l)) ?? 0) + 1) : m,
			new Map(),
		);
	const addedPins = tally(f.added, now);
	return new Set(
		[...tally(f.removed, before)].filter(([k, n]) => addedPins.get(k) === n).map(([k]) => k),
	);
};

const workflowChecks = (f, { mergeBase, required, dependabot, weak }) => {
	const before = f.oldPath ? (oldContent(mergeBase, f.oldPath) ?? []) : [];
	const now = readFileSync(f.path, "utf8").split("\n");
	const bumped = bumpedPins(f, before, now, dependabot);
	const kept = new Set(f.added.map((a) => a.text.trim()));
	const gone = new Set(f.removed.map((r) => r.text.trim()));
	const backedNow = backsRequired(f.path, now, required, before);
	for (const r of f.removed) {
		// The `stack` job decides whether typecheck, lint and test run (#264): guarded like `floor`.
		const guarded = CHECK_STEP.test(r.text) || GUARDED_JOBS.has(jobOf(before, r.line));
		const bump = bumped.has(bumpKey(before, r));
		if (guarded && !bump && !kept.has(r.text.trim()))
			weak("check-removed", f.path, `${r.line} (old)`);
	}
	// A workflow, or a floor job, that didn't exist at the merge base has no bar to lower.
	if (f.status === "added") return;
	const had = new Set(
		[...GUARDED_JOBS].filter((j) => before.some((l) => new RegExp(`^ {2}${j}:\\s*$`).test(l))),
	);
	for (const a of f.added) {
		// A skipped required job reports as passing, so a new `if:` counts too, on a job or step
		// that backs a required check (#308).
		const loosens =
			/continue-on-error:\s*true/.test(a.text) ||
			(/^\s*-?\s*if:/.test(a.text) && backedNow(a.line)) ||
			had.has(jobOf(now, a.line));
		if (loosens && !gone.has(a.text.trim()) && !bumped.has(bumpKey(now, a)))
			weak("check-removed", f.path, a.line);
	}
};

// Run counts (#99): the file's counts, old against new, one to one, read from code without its
// comments. Each old literal needs its own new literal at least as high, and each old count
// taken from a variable needs one that's still there. A count lowered, deleted (it falls back to
// a default the guard can't see), or turned from a variable into a literal is a cut (reviews
// of #133).
const runCountChecks = (f, { mergeBase, weak }) => {
	const removedKeys = new Map(f.removed.map((r) => [runCount(r.text)?.key, r]).filter(([k]) => k));
	if (!removedKeys.size) return;
	const before = (oldContent(mergeBase, f.oldPath ?? f.path) ?? []).map(runCount).filter(Boolean);
	const now = readFileSync(f.path, "utf8").split("\n").map(runCount).filter(Boolean);
	for (const [key, r] of removedKeys) {
		const literals = (cs) =>
			cs
				.filter((c) => c.key === key && c.n !== null)
				.map((c) => c.n)
				.sort((a, b) => b - a);
		const variables = (cs) => cs.filter((c) => c.key === key && c.n === null).length;
		const was = literals(before);
		const is = literals(now);
		const kept =
			variables(now) >= variables(before) &&
			is.length >= was.length &&
			was.every((n, i) => is[i] >= n);
		if (!kept) weak("property-runs-cut", f.path, `${r.line} (old)`);
	}
};

// Every check family that applies to one changed file, in a fixed order, so the findings list in
// the same order on every run.
const fileChecks = (f, ctx) => {
	if (f.status === "deleted") return deletedChecks(f, ctx);
	prettierSettingsChecks(f, ctx);
	if (isConstraints(f.path)) constraintsChecks(f, ctx);
	if (isProse(f.path)) return;
	lineChecks(f, ctx);
	if (isTest(f.path)) assertionChecks(f, ctx);
	if (basename(f.path) === "package.json") packageJsonChecks(f, ctx);
	if (WORKFLOW.test(f.path)) workflowChecks(f, ctx);
	runCountChecks(f, ctx);
	for (const line of configLoosening(withoutFormatting(f, ctx.mergeBase), ctx.mergeBase))
		ctx.weak("config-loosened", f.path, line);
};

export const guard = (changes, { mergeBase, today, constraintsNow, dependabot = false }) => {
	const findings = []; // { rule, file, line, key?, waivable }
	const notices = [];
	const ruleChanges = []; // CONSTRAINTS.md rules that changed, for the change report
	const push = (waivable) => (rule, file, line, key) =>
		findings.push({ rule, file, line, key, waivable });
	const required = requiredCheckSet(changes, mergeBase, notices);
	const vendored = vendoredFolders(changes, mergeBase);
	notices.push(...vendored.notices);
	const vendorOf = (path) =>
		[...vendored.folders].find(([prefix]) => path.startsWith(prefix))?.[1] ?? null;
	const skipped = new Map(); // vendored folder -> files skipped
	const ctx = {
		mergeBase,
		required,
		dependabot,
		ruleChanges,
		weak: push(true),
		always: push(false),
	};
	for (const f of changes) {
		// A file in a vendored skill folder, before and after a move: one moved in or out still counts.
		const vendor = vendorOf(f.path);
		if (vendor && vendorOf(f.oldPath ?? f.path) === vendor)
			skipped.set(vendor, (skipped.get(vendor) ?? 0) + 1);
		else fileChecks(f, ctx);
	}
	const exceptions = exceptionReview(changes, { mergeBase, today, constraintsNow });
	for (const x of exceptions.findings) ctx.always(x.rule, "CONSTRAINTS.md", x.line, x.key);
	notices.push(...exceptions.notices);
	// Named on every run, so a skip is never silent (loosening is loud).
	for (const [{ name, record }, n] of skipped)
		notices.push(`skipped ${n} changed file(s) of the vendored skill "${name}" (${record})`);
	const blocking = [];
	for (const f of findings) {
		const w =
			f.waivable && exceptions.waivers.find((x) => x.re.test(f.file) && x.rules.includes(f.rule));
		if (w) notices.push(`${f.rule} at ${f.file}:${f.line} waived by ${w.id}`);
		else blocking.push(f);
	}
	const { spent } = exceptions;
	// The spent rows take one of GitHub's 10 annotations, so the change report keeps the rest.
	const report = changeReport(ruleChanges, spent ? MAX_ANNOTATIONS - 1 : MAX_ANNOTATIONS);
	return { blocking, notices, report, spent };
};

const HINTS = {
	"rule-removed":
		"A rule-removed finding can also mean the rule's label changed: rename a rule in one commit and change its thresholds in another.",
	"threshold-removed":
		'A threshold-removed finding can also mean a number lost its direction words (">= 80%" becoming "80%"): compare the two lines.',
	"rule-narrowed":
		"A rule-narrowed finding means a listed item (a backticked token, or an item in a table's list cell) is gone from the rule. A rewording that drops one counts too: keep the item, or route it through an exception.",
	"config-loosened": "A tool config was loosened (CONSTRAINTS.md, Floor, last bullet).",
	// #99: name the real route. `guard / floor` is in ruleset `main checks`, which has no bypass, so
	// the admin's bypass merge (ruleset `main`) can't get a red guard through.
	"check-removed":
		"A workflow step that runs a check was removed, a job was allowed to fail, or the floor job changed. `guard / floor` has no bypass (ruleset `main checks`), so the routes are: keep the step; add an Exceptions row for `check-removed` on the workflow file in this PR (admin approval); or the admin lifts `main checks` for that one merge (ADR-0004). A Dependabot PR that only moves an action's pinned SHA passes on its own.",
};

const main = () => {
	const mergeBase = enterRepo(baseArg(process.argv));
	const changes = readChange(mergeBase);
	// FLOOR_GUARD_TODAY is for tests. In CI the real date always counts (#99), so a workflow edit
	// can't set the clock back on an expired row. Any non-empty GITHUB_ACTIONS or CI but "false" is CI.
	const set = (v) => Boolean(v) && v !== "false" && v !== "0";
	const inCI = set(process.env.GITHUB_ACTIONS) || set(process.env.CI);
	if (inCI && process.env.FLOOR_GUARD_TODAY)
		console.log("floor-guard: note: FLOOR_GUARD_TODAY is ignored in CI");
	const todayEnv = inCI ? undefined : process.env.FLOOR_GUARD_TODAY;
	const today = todayEnv
		? parseDate(todayEnv)
		: Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
	if (today === null) throw new CannotRun("FLOOR_GUARD_TODAY is not a YYYY-MM-DD date");
	let constraintsNow;
	try {
		constraintsNow = readFileSync("CONSTRAINTS.md", "utf8");
	} catch {
		throw new CannotRun("CONSTRAINTS.md is missing");
	}
	// Dependabot's PR only when the runner's actor is Dependabot and every commit in the PR is its
	// own: GITHUB_ACTOR is whoever pushed the commit the run is for (security review of #133).
	// The event payload also has to name Dependabot as the PR's author, from a branch of this repo,
	// not a fork (independent review of #133): GITHUB_ACTOR is only the latest event's actor.
	const authors = git(["log", "--no-merges", "--format=%an", `${mergeBase}..HEAD`])
		?.split("\n")
		.filter(Boolean) ?? ["?"];
	const pullRequest = () => {
		try {
			return (
				JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8")).pull_request ?? null
			);
		} catch {
			return null; // no event file: not a Dependabot PR
		}
	};
	const pr = pullRequest();
	const sameRepo =
		Boolean(pr?.head?.repo?.full_name) && pr.head.repo.full_name === pr.base?.repo?.full_name;
	const dependabot =
		process.env.GITHUB_ACTOR === "dependabot[bot]" &&
		pr?.user?.login === "dependabot[bot]" &&
		sameRepo &&
		authors.every((a) => a === "dependabot[bot]");
	const { blocking, notices, report, spent } = guard(changes, {
		mergeBase,
		today,
		constraintsNow,
		dependabot,
	});
	for (const n of notices) console.log(`floor-guard: note: ${n}`);
	// Spent rows first: their one annotation is counted in the change report's 10.
	const reports = [spent, report].filter(Boolean);
	for (const r of reports) {
		if (process.env.GITHUB_ACTIONS === "true") {
			// The report quotes text the PR wrote. Inside a stop-commands block with an unguessable
			// token, no line of it can run as a workflow command; the annotations come after the block.
			const token = randomUUID();
			console.log(`::stop-commands::${token}`);
			console.log(r.log);
			console.log(`::${token}::`);
			for (const a of r.annotations) console.log(a);
		} else {
			console.log(r.log);
		}
		if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, r.summary);
	}
	if (blocking.length === 0) {
		// A changed CONSTRAINTS.md is never reported as clean: the admin still reads it.
		console.log(
			report
				? "floor-guard: no floor violations; CONSTRAINTS.md changed, so the admin reads the rules above"
				: "floor-guard: clean",
		);
		return 0;
	}
	console.error(`floor-guard: ${blocking.length} floor violation(s):`);
	for (const f of blocking)
		console.error(`  [${f.rule}] ${f.file}:${f.line}${f.key ? ` (rule "${f.key}")` : ""}`);
	for (const rule of new Set(blocking.map((f) => f.rule)))
		if (HINTS[rule]) console.error(`\n${HINTS[rule]}`);
	console.error(
		"\nEach lowers the bar. Fix the code, or add an Exceptions row to CONSTRAINTS.md in this PR (admin approval).",
	);
	console.error("Unfinished work and invalid or expired exceptions can never be waived.");
	return 1;
};

if (isMain(import.meta.url)) {
	try {
		process.exitCode = main();
	} catch (e) {
		console.error(
			`floor-guard: cannot run: ${e instanceof CannotRun ? e.message : (e?.stack ?? e)}`,
		);
		process.exitCode = 2;
	}
}
