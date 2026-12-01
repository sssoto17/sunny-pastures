// rule-text.mjs: what a CONSTRAINTS.md rule's text says, for the floor guard (#530): its numbers
// with their direction and unit, its listed items, stages and severity, its clauses, and the words
// that may carve out an exception. The verdicts that name a finding stay in floor-guard.mjs.

import { words } from "./rules.mjs";

// Tokens that contain digits but aren't thresholds: issue refs, dates, versions, IDs such as
// MUST-10.1, BASE-04, E1, v8 or p95, and link targets.
const NOT_NUMBERS = [
	/\(https?:[^)]*\)|https?:\/\/\S+/g,
	/#\d+/g,
	/\b\d{4}-\d{2}-\d{2}\b/g,
	/\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4}\b/g,
	/\b\d+(\.\d+){2,}\b/g,
	/\b[A-Za-z][A-Za-z-]*\d[\w.-]*/g,
];
export const numbersOf = (text) => {
	let t = text.replace(/\*\*/g, "").replace(/\s+/g, " ");
	for (const re of NOT_NUMBERS) t = t.replace(re, " ");
	return thresholds(t);
};
// A rule's numbers. In a table row each cell is read on its own, takes its column's direction
// when its own words give none, and the ratchet "Today" cell is left to compareRule.
export const ruleNumbers = (r) => {
	if (r.kind !== "row") return numbersOf(r.text);
	return r.cells.flatMap((c, i) => {
		const h = r.headers[i] ?? "";
		if (/^today$/i.test(h)) return [];
		const dir = MAX_HEADER.test(h) ? "max" : null;
		return numbersOf(c).map((x) => ({ ...x, dir: x.dir ?? dir }));
	});
};
const PROSE_HEADER = /why|reason|covers|what is checked|notes?/i;
// Numbers are judged by direction (compareNumbers), so list items compare with them masked.
const norm = (s) =>
	s
		.replace(/[`*]/g, "")
		.replace(/(?<![A-Za-z])\d+(\.\d+)*/g, "N")
		.replace(/\s+/g, " ")
		.replace(/[.:]+$/, "")
		.trim()
		.toLowerCase();
const ticks = (t) => new Set([...t.matchAll(/`([^`]+)`/g)].map((m) => m[1]));
// A table's list cells: every cell but the key, prose columns and a ratchet's "Today".
const isListCell = (r, i) =>
	i > 0 && !PROSE_HEADER.test(r.headers[i] ?? "") && !/^today$/i.test(r.headers[i] ?? "");
// A list cell's items, split at `,` and `;` only. Splitting at sentence ends too would let a new
// sentence slip in between two items without removing either, so an item appended right before a
// full stop still reads as a removed item and fails (closed).
const segments = (r) => r.cells.flatMap((c, i) => (isListCell(r, i) ? c.split(/[,;]/) : []));
// What a rule lists: backticked tokens, plus the items of a table's list cells.
export const listed = (r) => {
	if (r.kind !== "row") return new Set(ticks(r.text));
	const out = new Set();
	r.cells.forEach((c, i) => {
		if (isListCell(r, i)) for (const t of ticks(c)) out.add(`\`${norm(t)}\``);
	});
	for (const item of segments(r)) if (norm(item)) out.add(norm(item));
	return out;
};
// The items of a row's list cells that are new in `now` and read as a clause: two or more words
// outside code spans ("not tests"). A new item of one word or none ("`structuredClone`", "and
// `queueMicrotask`") is an addition, which tightens (#122). It only warns, so it errs towards
// warning.
export const newClauses = (old, now) => {
	if (now.kind !== "row") return [];
	const was = new Set(segments(old).map(norm));
	return segments(now).filter(
		(s) => !was.has(norm(s)) && (s.replace(/`[^`]*`/g, " ").match(/[a-z]{2,}/gi) ?? []).length >= 2,
	);
};
export const cellOf = (r, header) => {
	const i = r.headers?.findIndex((h) => new RegExp(`^${header}$`, "i").test(h)) ?? -1;
	return i > -1 ? (r.cells[i] ?? "") : null;
};
export const similarity = (a, b) => {
	const A = words(a);
	const B = words(b);
	let shared = 0;
	for (const w of A) if (B.has(w)) shared++;
	return shared / Math.max(1, A.size + B.size - shared);
};
const MIN_BEFORE = /(>=|>|≥|at least|minimum|\bmin\b|no less than|not fall|not drop)\s*$/;
const MAX_BEFORE =
	/(<=|<|≤|at most|maximum|\bmax\b|no more than|under|below|not grow|not exceed|within)\s*$/;
const MIN_AFTER = /^\s*\S*\s*(or more|or higher|must not fall|must not drop)/;
// "400 changed lines" (the split size) and "0.5 points" (a ratchet's tolerance) are caps.
const MAX_AFTER =
	/^\s*\S*\s*(or less|or lower|must not grow|must not exceed|changed lines|points?\b)/;
// A table column whose numbers are caps even without direction words.
const MAX_HEADER = /^(tolerance|budget|limit)$/i;
// Words that qualify a unit rather than name it.
const QUALIFIER = /^(changed|new|added|removed|total|more|extra)$/;
const thresholds = (t) => {
	const out = [];
	const re = /\d+(?:\.\d+)?/g;
	let m;
	let last = null; // the previous number with a direction, and where it ended
	while ((m = re.exec(t))) {
		const before = t.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
		const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40).toLowerCase();
		let dir =
			MIN_BEFORE.test(before) || MIN_AFTER.test(after)
				? "min"
				: MAX_BEFORE.test(before) || MAX_AFTER.test(after)
					? "max"
					: null;
		// A number listed right after a capped one shares its direction: in "at most 10 files or 800
		// lines" the 800 is a cap too (#99). Only across a short "or", "and" or comma, in one clause.
		const gap = last ? t.slice(last.end, m.index) : "";
		let via = null;
		if (!dir && last && gap.length <= 30 && !/[.;|]/.test(gap) && /\b(or|and)\b|,/.test(gap)) {
			dir = last.dir;
			via = /\band\b/.test(gap) && !/\bor\b/.test(gap) ? "and" : "or";
		}
		if (dir) last = { dir, end: m.index + m[0].length };
		// The unit is the word right after the number ("changed", "files", "%", "ms"), so numbers pair
		// by what they count, not by position (#99).
		// A qualifier ("changed", "new", "total") takes the next word too, so "400 changed lines" and "400
		// changed files" count different things (review of #133).
		const words = /^\s*(%|[a-z]+)(?:\s+([a-z]+))?/.exec(after) ?? [];
		const unit = [words[1], QUALIFIER.test(words[1] ?? "") ? words[2] : null]
			.filter(Boolean)
			.map((w) => w.replace(/s$/, ""))
			.join(" ");
		out.push({ n: Number(m[0]), dir, unit, via });
	}
	return out;
};
const STAGE_CELL = /^(edit|task end|ci|preview|gate)(\s*,\s*(edit|task end|ci|preview|gate))*$/i;
export const stages = (t) =>
	new Set(
		t
			.split("|")
			.map((c) => c.trim())
			.filter((c) => STAGE_CELL.test(c))
			.flatMap((c) => c.toLowerCase().split(/\s*,\s*/)),
	);
export const WEAKER_SEVERITY = /_\(warn\)_|\(not required\)/;
// Words that carve an exception out of a rule (#122). A rule that gains one may be narrowed, even
// when every listed item survives: "…except in X" keeps them all and still lowers the bar. It's a
// warning for the admin, not a failure (admin, 9 Nov): the list is a tripwire, not a parser, and
// the change report shows every changed rule whether it trips or not.
const NARROWING =
	/\bexcept\w*|\bunless\b|\bbut not\b|\bonly\b|\bmay\b|\bcan also\b|\bother than\b|\bapart from\b|\baside\b|\bbesides\b|\bsave for\b|\bexclud\w*|\bexempt\w*|\ballow\w*|\bpermit\w*|\bwaive\w*|\boptional\w*|\bwarn\w*|\bskip\w*|\bignor\w*|\boutside\b|\bfine\b|\bno longer\b|\bas long as\b|\bprovided that\b|\b(does not|doesn't|do not|don't|need not|needn't) (apply|count)\b/g;
// A negation added or dropped flips a rule ("is blocked" / "is not blocked"), so both directions warn.
const NEGATION = /\b(not|no|never|none|nothing|nor|cannot|can't|mustn't|isn't|aren't|won't)\b/g;
// Code spans are names (a suppression comment's, say), so adding one to a list isn't a
// carve-out; a carve-out hidden in one still shows in the change report.
const wordsMatching = (re, text) =>
	text
		.replace(/`[^`]*`/g, " ")
		.replace(/[*_]/g, "")
		.replace(/\s+/g, " ")
		.toLowerCase()
		.match(re) ?? [];
// The matches `b` has more of than `a`, counted (so a rule that already says "only" can keep it).
const surplus = (re, a, b) => {
	const left = wordsMatching(re, a);
	return wordsMatching(re, b).filter((w) => {
		const i = left.indexOf(w);
		if (i === -1) return true;
		left.splice(i, 1);
		return false;
	});
};
// Places to hide text the rendered file doesn't show, or shows somewhere else.
const HIDING = [
	[/<!--/g, "adds an HTML comment"],
	[/\[\^[^\]\s]+\]/g, "adds a footnote"],
];
// A rule's clauses: split at `,`, `;` and full stops. Only the warning uses this split; the
// blocking check (listed) splits list cells at `,` and `;` only.
const clausesOf = (t) =>
	t
		.split(/[,;]|\.(?=\s|$)/)
		.map((s) => s.trim())
		.filter(Boolean);
const wordCount = (s) => (s.replace(/`[^`]*`/g, " ").match(/[a-z]{2,}/gi) ?? []).length;
// Clauses of `nowText` that are new: not in `oldText`, and not an edit of an old clause (as similar
// as a reworded paragraph, and not two or more words longer). A typo fix pairs with its old clause;
// "Fixtures are okay." doesn't pair with anything.
export const proseClauses = (oldText, nowText) => {
	const was = clausesOf(oldText);
	const is = clausesOf(nowText);
	const wasSet = new Set(was.map(norm));
	const isSet = new Set(is.map(norm));
	const gone = was.filter((c) => !isSet.has(norm(c)));
	return is.filter((c) => {
		if (wasSet.has(norm(c))) return false;
		const i = gone.findIndex((g) => similarity(g, c) >= 0.5 && wordCount(c) - wordCount(g) < 2);
		if (i > -1) {
			gone.splice(i, 1);
			return false;
		}
		return wordCount(c) >= 2;
	});
};
// Why a change from `oldText` to `nowText` may carve out an exception ('' for a new rule). A
// negation only flips a rule that existed: in a new rule it's usually a prohibition, which tightens.
export const narrowingLabels = (oldText, nowText) => [
	...new Set([
		...surplus(NARROWING, oldText, nowText).map((w) => `adds "${w}"`),
		...(oldText ? surplus(NEGATION, oldText, nowText).map((w) => `adds "${w}"`) : []),
		...surplus(NEGATION, nowText, oldText).map((w) => `drops "${w}"`),
		...HIDING.filter(([re]) => surplus(re, oldText, nowText).length).map(([, label]) => label),
	]),
];
