// change-report.mjs: the floor guard's report of every changed CONSTRAINTS.md rule (#122): a word
// diff of old and new, the carve-out marks, and the log, job summary and annotations it prints.
// It quotes only CONSTRAINTS.md, with key-like text redacted, never code (ADR-0004).

import { escapeData, escapeProp, MAX_ANNOTATIONS } from "./annotations.mjs";

// What a rule sits under: the last sentence of the paragraph that introduces its list ("Also
// blocked, with no exception possible:"), or its section's title.
export const contextOf = (rules, r) => {
	const i = rules.indexOf(r);
	for (let k = i - 1; k >= 0 && rules[k].sectionNo === r.sectionNo; k--) {
		if (rules[k].kind === "para")
			return flat(rules[k].text)
				.split(/(?<=[.!?])\s+/)
				.pop()
				.slice(-80);
		if (rules[k].kind !== r.kind) break;
	}
	return r.section;
};

// The change report's marks, in git's --word-diff style. Tokens keep their leading space, so
// joining them gives back the text; `,` and `;` are tokens of their own, so "too" stays "too" when
// "; …" is appended to it.
const tokens = (t) =>
	t
		.replace(/\s+/g, " ")
		.trim()
		.match(/ ?[,;]| ?[^\s,;]+/g) ?? [];
const wordDiff = (was, now) => {
	const a = tokens(was);
	const b = tokens(now);
	const same = (x, y) => x.trim() === y.trim();
	// Longest common subsequence, filled from the end so the walk below runs forwards.
	const common = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			common[i][j] = same(a[i], b[j])
				? common[i + 1][j + 1] + 1
				: Math.max(common[i + 1][j], common[i][j + 1]);
	const ops = [];
	let i = 0;
	let j = 0;
	while (i < a.length || j < b.length) {
		if (i < a.length && j < b.length && same(a[i], b[j])) ops.push(["=", a[i++], b[j++]]);
		else if (j < b.length && (i === a.length || common[i][j + 1] >= common[i + 1][j]))
			ops.push(["+", null, b[j++]]);
		else ops.push(["-", a[i++], null]);
	}
	// One side: unchanged tokens as they are, its own changed runs wrapped in marks.
	const render = (pick, mark, open, close) => {
		let out = "";
		let run = "";
		const flush = () => {
			if (run) out += `${/^ */.exec(run)[0]}${open}${run.trimStart()}${close}`;
			run = "";
		};
		for (const op of ops) {
			const t = pick(op);
			if (t === null) continue;
			if (op[0] === mark) run += t;
			else {
				flush();
				out += t;
			}
		}
		flush();
		return out.trim();
	};
	return {
		was: render((op) => op[1], "-", "[-", "-]"),
		now: render((op) => op[2], "+", "{+", "+}"),
	};
};

const flat = (t) => t.replace(/\s+/g, " ").trim();
// Two tiers (admin, 9 Nov), so a real carve-out stands out on a PR where most changes trip
// something. Weak reasons are common in honest edits: a new rule or new text, a new clause in prose,
// and everyday words. Every other reason (a move to another list, a carve-out phrase, a negation, a
// hidden comment or footnote, a new clause in a list cell) is strong.
// `warn…` stays strong: "blocked unless" becoming "warned unless" drops a severity.
const WEAK_WORD = /^(only|may|can also|fine|outside|skip\w*)$/;
const WEAK_REASON = new Set(["adds a rule", "adds text outside the rules", "adds a clause"]);
const isStrong = (reason) => {
	const word = /^adds "(.+)"$/.exec(reason)?.[1];
	return word ? !WEAK_WORD.test(word) : !WEAK_REASON.has(reason);
};
const tierOf = (c) => (c.narrows.some(isStrong) ? "strong" : c.narrows.length ? "weak" : null);
// One entry per changed rule: a heading line, then was/now lines. A changed row shows only the
// cells that changed, each under its column's name.
const reportEntries = (changes) =>
	changes.map((c) => {
		const where = c.now ? `CONSTRAINTS.md:${c.now.line}` : `CONSTRAINTS.md:${c.old.line} (old)`;
		const head = `${c.kind}: ${where} ${c.kind === "other" ? "(not a rule)" : `(rule "${c.key}")`}`;
		const strong = c.narrows.filter(isStrong);
		const weak = c.narrows.filter((r) => !isStrong(r));
		const warn = [
			...(strong.length
				? [`warning [rule-narrowed]: ${strong.join(", ")}; check it isn't a carve-out`]
				: []),
			...(weak.length ? [`note [check]: ${weak.join(", ")}`] : []),
		];
		if (!c.now) return { c, head, lines: [`was: [-${flat(c.old.text)}-]`] };
		if (!c.old) return { c, head, lines: [...warn, `now: {+${flat(c.now.text)}+}`] };
		if (c.kind === "moved")
			return {
				c,
				head,
				lines: [
					...warn,
					`from: CONSTRAINTS.md:${c.old.line} (old), under "${c.from}"`,
					`to: under "${c.to}"`,
					`text: ${flat(c.now.text)}`,
				],
			};
		const lines = [...warn];
		if (c.old.kind === "row" && c.old.cells.length === c.now.cells.length) {
			c.now.cells.forEach((cell, k) => {
				if (cell === c.old.cells[k]) return;
				const d = wordDiff(c.old.cells[k], cell);
				lines.push(
					`${c.now.headers[k] || `column ${k + 1}`}:`,
					`  was: ${d.was}`,
					`  now: ${d.now}`,
				);
			});
		} else {
			const d = wordDiff(c.old.text, c.now.text);
			lines.push(`was: ${d.was}`, `now: ${d.now}`);
		}
		return { c, head, lines };
	});

// Workflow-command data escapes `%`, CR and LF; property values also escape `:` and `,`.
// The report quotes the file, so a key pasted into it would reach the log. Any unbroken run of 24
// or more key-like characters with both a letter and a digit is replaced; this file's own words
// and paths have no such run. gitleaks (`guard / secrets`, #42) is the check meant for secrets.
const KEY_LIKE = /[A-Za-z0-9_+/=-]{24,}/g;
const redact = (s) =>
	s.replace(KEY_LIKE, (m) => (/[A-Za-z]/.test(m) && /\d/.test(m) ? "[redacted]" : m));
// The report of every changed CONSTRAINTS.md rule: for the log, the job summary, and warning
// annotations, which GitHub shows on the PR's Files changed tab next to the changed line.
export const changeReport = (changes, max = MAX_ANNOTATIONS) => {
	if (!changes.length) return null;
	const entries = reportEntries(changes).map((e) => ({
		...e,
		head: redact(e.head),
		lines: e.lines.map(redact),
	}));
	const narrowed = changes.filter((c) => tierOf(c) === "strong").length;
	const toCheck = changes.filter((c) => tierOf(c) === "weak").length;
	const counts = [
		narrowed && `${narrowed} may narrow a rule`,
		toCheck && `${toCheck} to check`,
	].filter(Boolean);
	const intro = `CONSTRAINTS.md: ${changes.length} rule(s) changed${counts.map((s) => `, ${s}`).join("")}. The admin reads each one at merge (CONSTRAINTS.md, "Guarding the bar"). {+…+} marks added text, [-…-] removed text.`;
	const log = [
		`floor-guard: ${intro}`,
		...entries.flatMap((e) => [`  ${e.head}`, ...e.lines.map((l) => `    ${l}`)]),
	].join("\n");
	// Every entry sits in one fence, longer than any run of tildes or backticks in the text.
	const body = entries.flatMap((e) => [e.head, ...e.lines.map((l) => `  ${l}`), ""]).join("\n");
	const fence = "~".repeat(Math.max(3, ...[...body.matchAll(/~+/g)].map((m) => m[0].length + 1)));
	const summary = `### floor guard: CONSTRAINTS.md changes\n\n${intro}\n\n${fence}text\n${body}${fence}\n`;
	// GitHub keeps only 10 warning annotations per step, so past `max` (10, or fewer when another
	// report shares the step) the last one points to the summary, and the possible narrowings go
	// first, then the ones to check.
	const rank = { strong: 0, weak: 1, null: 2 };
	const ranked = [...entries].sort((a, b) => rank[tierOf(a.c)] - rank[tierOf(b.c)]);
	const shown = ranked.length > max ? ranked.slice(0, max - 1) : ranked;
	const TITLES = {
		strong: "CONSTRAINTS.md rule may be narrowed (admin reads)",
		weak: "CONSTRAINTS.md rule to check (admin reads)",
	};
	const annotations = shown.map((e) => {
		const line = e.c.now ? `,line=${e.c.now.line}` : "";
		const title = TITLES[tierOf(e.c)] ?? `CONSTRAINTS.md rule ${e.c.kind}`;
		return `::warning file=CONSTRAINTS.md${line},title=${escapeProp(title)}::${escapeData([e.head, ...e.lines].join("\n"))}`;
	});
	if (shown.length < ranked.length) {
		annotations.push(
			`::warning file=CONSTRAINTS.md,title=${escapeProp("CONSTRAINTS.md: more changes")}::${ranked.length - shown.length} more changed rules are in the job summary and the guard's log.`,
		);
	}
	return { log, summary, annotations };
};
