// exceptions.mjs: CONSTRAINTS.md's Exceptions rows for the floor guard (#99, #530): reading a row,
// checking every row's validity and expiry, the waivers the rows this PR adds grant, and the rows
// an earlier PR added, which are spent (#271). `exceptionReview` is the one entry point.
import { existsSync } from "node:fs";

import { git, oldContent } from "../diff.mjs";
import { escapeData, escapeProp } from "./annotations.mjs";
import { insideHtml, parseRules } from "./rules.mjs";

const FREEZE = "2026-12-20"; // CONSTRAINTS.md, Exceptions: never past the feature freeze
const MAX_EXCEPTION_DAYS = 30;

// Exceptions rows: | ID | Rule | Path | Reason | Owner | Expires |
const MONTHS = {
	jan: 0,
	feb: 1,
	mar: 2,
	apr: 3,
	may: 4,
	jun: 5,
	jul: 6,
	aug: 7,
	sep: 8,
	oct: 9,
	nov: 10,
	dec: 11,
};
// A real calendar day only: `Date.UTC` rolls `2026-11-31` over to 1 Dec, so the result must give
// back the same year, month and day (review of #131).
const utcDay = (y, mo, d) => {
	const t = Date.UTC(y, mo, d);
	const back = new Date(t);
	return back.getUTCFullYear() === y && back.getUTCMonth() === mo && back.getUTCDate() === d
		? t
		: null;
};
export const parseDate = (s) => {
	const t = s.replace(/[`*_]/g, "").trim();
	let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
	if (m) return utcDay(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/.exec(t);
	const month = m ? MONTHS[m[2].toLowerCase()] : undefined;
	if (m && month !== undefined) return utcDay(Number(m[3]), month, Number(m[1]));
	return null;
};
// The findings an Exceptions row can waive, by the name its Rule column uses (#99). Unfinished work
// and the exception-* findings are never waivable.
export const WAIVABLE = new Set([
	"silenced-checker",
	"test-made-easier",
	"test-deleted",
	"assertion-removed",
	"property-runs-cut",
	"config-loosened",
	"check-removed",
	"rule-removed",
	"rule-narrowed",
	"threshold-removed",
	"threshold-loosened",
	"threshold-changed",
	"severity-dropped",
	"stage-moved",
]);
// A Rule cell names one or more findings, as `silenced-checker` or "silenced checker".
const ruleNames = (cell) =>
	cell
		.split(/[,;]/)
		.map((s) => s.replace(/[`*_]/g, "").trim().toLowerCase().replace(/\s+/g, "-"))
		.filter(Boolean);
// The cells of a row-shaped line: blockquote markers and the outer pipes are optional, as GFM
// renders a row without them (review of #131).
const rowCells = (text) =>
	text
		.trim()
		.replace(/^(?:>\s*)+/, "")
		.replace(/^\|/, "")
		.replace(/\|\s*$/, "")
		.split("|")
		.map((c) => c.trim());
// A row's cells as one string, to match a row before and now: padding, the optional outer pipes and
// a run of spaces inside a cell change nothing GitHub renders, so a re-padded or re-wrapped row is the
// same row and waives nothing again (#345). Whitespace is all it ignores: any other edit to a cell is
// a changed row, which waives and is checked as new.
const rowKey = (text) =>
	rowCells(text)
		.map((c) => c.replace(/\s+/g, " "))
		.join("|");
const parseException = (text) => {
	const cells = rowCells(text);
	return {
		id: exceptionId(cells[0]),
		rules: ruleNames(cells[1] ?? ""),
		path: (cells[2] ?? "").replace(/`/g, ""),
		reason: cells[3] ?? "",
		owner: cells[4] ?? "",
		expires: parseDate(cells[5] ?? ""),
	};
};
// A Path names one file or folder, so its first segment is literal: `**`, `*/**` and `**/*.ts`
// would each waive a rule across the repo.
const tooBroad = (path) => {
	// One file (`packages/sim/src/a.ts`) or one folder (`packages/sim/` or `packages/sim/**`): no
	// wildcard anywhere else, so `packages/*/src/**` and `apps/**/x.ts` fail (security review, #99).
	const folder = path.endsWith("/**") || path.endsWith("/");
	const body = path.replace(/\/\*\*$|\/$/, "");
	if (!body || /[*?[\]{}]/.test(body)) return true;
	// The widest folder is one package or a folder inside it (admin, 9 Nov): a folder needs two
	// segments, so `packages/sim/` passes and `packages/**`, `apps/` and `docs/` don't.
	return folder && body.split("/").filter(Boolean).length < 2;
};
// A Path no file can have: a leading `/`, an empty segment, or a `.` or `..` segment. Paths are
// relative to the repo's top and have none of these.
const neverMatches = (path) =>
	/^\//.test(path) || /\/\//.test(path) || /(^|\/)\.{1,2}(\/|$)/.test(path);
// An Exceptions row's ID, without emphasis: `**E1**` is E1.
// Emphasis only around it: `**E1**` is E1, but `E*1` is no ID at all.
const exceptionId = (cell = "") => cell.trim().replace(/^[*_`]+|[*_`]+$/g, "");
export const isExceptionId = (cell) => /^E\d+$/.test(exceptionId(cell ?? ""));
const EXCEPTIONS_HEADER = ["ID", "Rule", "Path", "Reason", "Owner", "Expires"].join("|");
export const globToRegExp = (glob) =>
	new RegExp(
		"^" +
			glob
				.split(/(\*\*\/?|\*)/)
				.map((p) =>
					p.startsWith("**") ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"),
				)
				.join("") +
			(glob.endsWith("/") ? ".*" : "") +
			"$",
	);

// Spent Exceptions rows (#271; ADR-0004, "Exceptions rows"). Only a row the PR adds waives anything
// (`addedRows` in `guard`), so every row in the base's table was added by an earlier PR (merged, or
// with `--base` on a stack part an earlier part, #310) and can no longer waive anything; only its expiry and validity are still checked. Each one is a
// warning, never a finding, so the next PR can remove it without a cleanup PR of its own. A row
// this PR rewrites under the same ID is a new row, which waives, so it isn't named. A Path that no
// file in the checkout matches is named too, as a second reason.
const checkoutFiles = () =>
	(git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]) ?? "")
		.split("\0")
		.filter((f) => f && existsSync(f));
const spentRows = (baseRows, allNow, addedRows) => {
	const rewritten = new Set(addedRows.map((r) => parseException(r.text).id));
	const all = baseRows.length ? checkoutFiles() : [];
	return baseRows
		.map((r) => ({ r, e: parseException(r.text) }))
		.filter(({ e }) => !rewritten.has(e.id))
		.map(({ r, e }) => {
			const re = e.path && !neverMatches(e.path) ? globToRegExp(e.path) : null;
			const kept = allNow.find((n) => rowKey(n.text) === rowKey(r.text));
			return {
				id: e.id,
				path: e.path,
				line: kept?.line ?? null,
				gone: !re || !all.some((f) => re.test(f)),
			};
		});
};
// The spent rows for the log, the job summary and one warning annotation, on the first row this PR
// keeps. Base rows are the base's committed text, and a Path is one line, so it is quoted as it is:
// `redact` would hide a path like `.github/workflows/check-103-claude.yml`. The annotation escapes it.
// Only a PR that already edits CONSTRAINTS.md is told to remove a row: editing it makes any PR
// code-owned (#310). With `--base` on a stack part the base is an earlier part, whose rows haven't
// merged yet, so the intro claims only that an earlier PR added the row (#310).
const spentReport = (spent, editsConstraints) => {
	if (!spent.length) return null;
	const intro = `${spent.length} spent Exceptions row(s): each is in the base's table, so an earlier PR added it, and only rows a PR adds waive anything (CONSTRAINTS.md, "Exceptions"). A warning, not a finding.`;
	const todo = editsConstraints
		? "remove it in this PR"
		: "the next PR that edits `CONSTRAINTS.md` removes it";
	const lines = spent.map(
		(s) =>
			`${s.id} \`${s.path}\`: ${s.line ? `CONSTRAINTS.md:${s.line}, ${todo}` : "this PR removes it"}${s.gone ? "; no file matches its Path" : ""}`,
	);
	const at = spent.find((s) => s.line)?.line;
	return {
		log: [`floor-guard: warning: ${intro}`, ...lines.map((l) => `  ${l}`)].join("\n"),
		summary: `### floor guard: spent Exceptions rows\n\n${intro}\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`,
		annotations: [
			`::warning file=CONSTRAINTS.md${at ? `,line=${at}` : ""},title=${escapeProp("CONSTRAINTS.md: spent Exceptions rows")}::${escapeData([intro, ...lines].join("\n"))}`,
		],
	};
};

export const isConstraints = (f) => f === "CONSTRAINTS.md";

// Only a level-2 `## Exceptions` heading holds waivers, and the file has exactly one: a second
// one fails (#99), since an earlier empty one once hid the real table. Titles match without case.
const exceptionRows = (lines) => {
	const rules = parseRules(lines);
	// A heading in a list item or a block quote counts as a second one, but never as the first.
	const level2 = rules.headings.filter(
		(h) => h.level === 2 && h.title.toLowerCase() === "exceptions",
	);
	const no = level2.length === 1 && !level2[0].nested ? level2[0].no : null;
	// Waivers come from one table only: the section's single table with exactly the Exceptions
	// header, written at the left margin, rows included. A table in a list item, a second table
	// with that header or a table with another header waives nothing (security review, #131). Nor
	// does a table inside an element that HTML above it left open, such as `<details>` (#132).
	const inSection = rules.filter((r) => r.kind === "row" && r.sectionNo === no);
	const tables = [
		...new Set(
			inSection
				.filter(
					(r) =>
						r.headers.join("|") === EXCEPTIONS_HEADER &&
						r.table.topLevel &&
						/^\|/.test(r.table.text) &&
						!insideHtml(rules.html, r.table.line),
				)
				.map((r) => r.table),
		),
	];
	const table =
		tables.length === 1 ? inSection.filter((r) => r.table === tables[0] && /^\|/.test(r.text)) : [];
	// A row of the table with no E<n> ID (`E*1`, `X1`) would neither waive nor expire: it fails.
	const malformed = table.filter((r) => !isExceptionId(r.key) && r.key !== "_none_");
	return {
		waiving: table.filter((r) => isExceptionId(r.key)),
		malformed,
		repeated: level2.slice(1),
	};
};
// Expiry and validity read every row-shaped line in the file, whatever heading, fence or comment
// it sits in, so no formatting can hide an expired row from them (review of #99). The ID is read
// the same way as for a waiver, so no row can waive without being checked (security review).
const rowLines = (lines) =>
	lines
		.map((text, i) => ({ line: i + 1, text }))
		.filter((l) => l.text.includes("|") && isExceptionId(rowCells(l.text)[0]));

// An ID used twice in the file fails, every row of it, and neither one waives (review of #131).
// An ID reused after its row was removed in an earlier PR needs the history: a known limit.
const repeatedIdsOf = (allNow) => {
	const ids = allNow.map((r) => ({ line: r.line, id: parseException(r.text).id }));
	return {
		ids,
		repeated: new Set(
			ids.filter((x, i) => ids.findIndex((y) => y.id === x.id) !== i).map((x) => x.id),
		),
	};
};

// The rows this PR adds, as waivers or as findings: a waiver needs a Path that matches something
// but not too much, waivable Rules only, and an expiry within the limit.
const newWaivers = (addedRows, repeatedIds, today, fail, notices) => {
	const waivers = [];
	const latest = Math.min(today + MAX_EXCEPTION_DAYS * 864e5, Date.parse(FREEZE));
	for (const a of addedRows) {
		const e = parseException(a.text);
		// Reported elsewhere, with every other row: a repeated ID, no reason or owner, a date it
		// can't read, or one already past.
		if (repeatedIds.has(e.id) || !e.reason || !e.owner || e.expires === null || e.expires < today)
			continue;
		if (!e.path || neverMatches(e.path) || !e.rules.length || e.rules.some((x) => !WAIVABLE.has(x)))
			fail("exception-invalid", a.line, e.id);
		else if (tooBroad(e.path)) fail("exception-too-broad", a.line, e.id);
		else if (e.expires > latest) fail("exception-too-long", a.line, e.id);
		else {
			waivers.push({ ...e, re: globToRegExp(e.path) });
			notices.push(`new exception ${e.id} on ${e.path} for ${e.rules.join(", ")}`);
		}
	}
	return waivers;
};

// The waiving rows this PR adds: those not in the merge base's CONSTRAINTS.md. With the file
// unchanged, none.
const addedRowsOf = (waiving, allNow, constraints, mergeBase) => {
	const before = constraints
		? rowLines(oldContent(mergeBase, constraints.oldPath ?? constraints.path) ?? [])
		: allNow;
	const rowsBefore = new Set(before.map((r) => rowKey(r.text)));
	return waiving.filter((r) => !rowsBefore.has(rowKey(r.text)));
};

// Every row, new or old: a date the guard can't read would otherwise never expire.
const expiryChecks = (allNow, today, fail) => {
	for (const r of allNow) {
		const e = parseException(r.text);
		if (e.expires === null) fail("exception-invalid", r.line, e.id);
		else if (e.expires < today) fail("exception-expired", r.line, e.id);
	}
};

// Exceptions: added rows waive weak findings on their path; every row must still be valid.
// Rows come from the parsed Exceptions table only, never from raw diff lines, so a row-shaped
// line in a code fence, a comment or another table can't waive anything. Returns the findings
// on CONSTRAINTS.md (`{ rule, line, key }`, none of them waivable), the waivers, the notices and
// the spent-rows report.
export const exceptionReview = (changes, { mergeBase, today, constraintsNow }) => {
	const findings = [];
	const notices = [];
	const fail = (rule, line, key) => findings.push({ rule, line, key });
	const constraints = changes.find((f) => isConstraints(f.path));
	const now = exceptionRows(constraintsNow.split("\n"));
	for (const h of now.repeated) fail("exceptions-heading-repeated", h.line);
	for (const r of now.malformed) fail("exception-invalid", r.line, r.key);
	const allNow = rowLines(constraintsNow.split("\n"));
	const addedRows = addedRowsOf(now.waiving, allNow, constraints, mergeBase);
	const { ids, repeated: repeatedIds } = repeatedIdsOf(allNow);
	for (const x of ids) if (repeatedIds.has(x.id)) fail("exception-invalid", x.line, x.id);
	// CONSTRAINTS.md asks every row for a reason and an owner.
	for (const r of now.waiving) {
		const e = parseException(r.text);
		if (!e.reason || !e.owner) fail("exception-invalid", r.line, e.id);
	}
	const waivers = newWaivers(addedRows, repeatedIds, today, fail, notices);
	expiryChecks(allNow, today, fail);
	const spent = spentReport(
		spentRows(
			exceptionRows(oldContent(mergeBase, "CONSTRAINTS.md") ?? []).waiving,
			allNow,
			addedRows,
		),
		Boolean(constraints),
	);
	return { findings, waivers, notices, spent };
};
