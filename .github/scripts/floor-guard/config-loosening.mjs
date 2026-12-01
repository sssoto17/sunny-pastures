// config-loosening.mjs: the floor guard's check of tool configs that can weaken a check
// (CONSTRAINTS.md, Floor, last bullet; #530). `configLoosening` dispatches on the file name to one
// check per config family; `withoutFormatting` first drops a change that only reformats (#138).
import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { oldContent } from "../diff.mjs";
import { blockComments, normalizeCode } from "./code-text.mjs";

// An ESLint rule turned off or down to a warning: `'rule': 'off'`, `'rule': 0`, `'rule': ['warn', …]`.
const RULE_OFF =
	/(["'][\w@/-]+["']|\w+)\s*:\s*\[?\s*["'](off|warn)["']|["'][\w@/-]+["']\s*:\s*\[?\s*[01]\b/;
const STRICT_KEYS =
	/"(strict\w*|noImplicit\w+|noUnused\w+|noUnchecked\w+|noFallthroughCasesInSwitch|noPropertyAccessFromIndexSignature|exactOptionalPropertyTypes|alwaysStrict|useUnknownInCatchVariables|allowUnreachableCode|allowUnusedLabels)"\s*:\s*(true|false)/;

export const isProse = (f) => /\.(md|mdx|txt)$/i.test(f);
// The key of the array a line sits in (`exclude: [`, `"exclude": [`), or null.
export const enclosingKey = (lines, n) => {
	const keyBefore = (s) => /["']?(\w+)["']?\s*:\s*$/.exec(s)?.[1] ?? null;
	const own = lines[n - 1] ?? "";
	const open = own.lastIndexOf("[");
	if (open > -1 && keyBefore(own.slice(0, open))) return keyBefore(own.slice(0, open));
	let depth = 0;
	for (let i = n - 2; i >= 0; i--) {
		const l = lines[i] ?? "";
		for (let j = l.length - 1; j >= 0; j--) {
			if (l[j] === "]") depth++;
			else if (l[j] === "[") {
				if (depth === 0) return keyBefore(l.slice(0, j));
				depth--;
			}
		}
	}
	return null;
};

// Tool configs that can weaken a check (CONSTRAINTS.md, Floor, last bullet). Returns the lines
// of one changed file that loosen it. A config that didn't exist at the merge base has no bar
// to lower, so only an explicit "off" or "false" counts there.
// #138: formatting-only changes in a guarded config count as unchanged, so a formatter (Prettier,
// #125) doesn't need Exceptions rows. Only JS, TS and JSON configs, by extension, where quotes and
// whitespace outside strings carry no meaning. YAML (indentation is meaning) and files without an
// extension are left to the exact checks (spec review of #141).
// Every file Prettier reads its settings from (#125). A new one, nested or at the root, overrides
// .prettierrc for its folder, and a deleted or renamed one drops the settings, so each counts as
// loosening the formatting check (security review of #147).
export const PRETTIER_CONFIG =
	/^(\.prettierrc(\.(json5?|ya?ml|toml|[cm]?[jt]s))?|prettier\.config\.[cm]?[jt]s)$/;
const FORMATTED_CONFIG =
	/^(eslint\.config|vitest\.config|tsconfig.*|\.?fallowrc|\.?fallow|stryker\.(conf|config)|\.?lighthouserc)\.(c|m)?[jt]s$|^(tsconfig.*|\.?fallowrc|\.?fallow|\.?lighthouserc)\.jsonc?$/;
// A guarded config whose whole old text and whole new text normalize equal changed only formatting
// (#138), so none of its changed lines count. Any other change keeps every finding in the file.
// Reading the whole file, from its first character, knows whether a line sits in code, a string, a
// template or a comment. Judging hunks or lines alone didn't: a formatter's changed boundary lines
// hid a move between blocks, and a hunk could start inside a comment or template opened above it
// (spec, admin and security reviews of #141). A PR that mixes a reformat with a content change in
// the same config gets every finding, so a reformat goes in a PR of its own.
export const withoutFormatting = (f, mergeBase) => {
	// .prettierrc has no extension and may be JSON or YAML, so it reads as unchanged only when both
	// versions parse as JSON to the same value (#125).
	if (basename(f.path) === ".prettierrc" && f.status === "modified") {
		const parse = (text) => {
			try {
				return JSON.stringify(JSON.parse(text));
			} catch {
				return null;
			}
		};
		const before = parse((oldContent(mergeBase, f.path) ?? []).join("\n"));
		return before !== null && before === parse(readFileSync(f.path, "utf8"))
			? { ...f, removed: [], added: [] }
			: f;
	}
	if (!FORMATTED_CONFIG.test(basename(f.path)) || f.status !== "modified") return f;
	const before = normalizeCode((oldContent(mergeBase, f.path) ?? []).join("\n"));
	const after = normalizeCode(readFileSync(f.path, "utf8"));
	return before !== null && before === after ? { ...f, removed: [], added: [] } : f;
};
// Second comment on #135 (review of #141): `/*` and `*/` added around lines the PR didn't touch
// switch a guarded config's rules or entries off without removing a line. A block comment that
// covers an unchanged line counts at its added delimiter. A file it can't scan fails closed: every
// added line with a `/*` or `*/` counts.
const commentedOut = (f) => {
	const added = new Set(f.added.map((a) => a.line));
	const spans = blockComments(readFileSync(f.path, "utf8"));
	if (spans === null) return f.added.filter((a) => /\/\*|\*\//.test(a.text)).map((a) => a.line);
	return spans
		.filter(([first, last]) => added.has(first) || added.has(last))
		.filter(([first, last]) => {
			for (let n = first; n <= last; n++) if (!added.has(n)) return true;
			return false;
		})
		.map(([first, last]) => (added.has(first) ? first : last));
};
// #667: a line that holds one of Fallow's `ignore*` lists and nothing else, `"ignoreX": ["a", "b"],`.
const IGNORE_LIST = /^\s*"(ignore\w*)"\s*:\s*\[((?:\s*"[^"\\]*"\s*,?)*)\s*\]\s*,?\s*$/;
const readIgnoreList = (text) => {
	const m = IGNORE_LIST.exec(text);
	return m ? { key: m[1], entries: [...m[2].matchAll(/"([^"\\]*)"/g)].map((e) => e[1]) } : null;
};
// An added Fallow line that only drops entries from an `ignore*` list a removed line held: Fallow
// then checks more, so the line tightens the config rather than loosening it (#667). Any entry
// counts, not only one Fallow reports as redundant: a drop that leaves a real finding fails Fallow's
// own check. Any other change on the line (an entry added or swapped, another key, a comment) still
// counts, and so does a key the old or new file holds more than once, such as a list in an override
// block, since the two lines might then be different scopes.
const narrowedIgnores = (removed, before, now) => {
	const once = (lines, key) =>
		lines.filter((l) => new RegExp(`"${key}"\\s*:`).test(l)).length === 1;
	const was = removed.map((r) => readIgnoreList(r.text)).filter(Boolean);
	return (text) => {
		const list = readIgnoreList(text);
		if (list === null || !once(before, list.key) || !once(now, list.key)) return false;
		return was.some((w) => w.key === list.key && list.entries.every((e) => w.entries.includes(e)));
	};
};
// Each config family's check: the lines of one changed file that loosen it. `ctx.newLines()` reads
// the file as it is now, and `ctx.mergeBase` names the base.

// A `!` line in .prettierignore re-includes a path, which widens the check (#125).
const ignoreFileLoosening = (f) => {
	const name = basename(f.path);
	const hits = [];
	for (const a of f.added) {
		const t = a.text.trim();
		if (t && !t.startsWith("#") && !(name === ".prettierignore" && t.startsWith("!")))
			hits.push(a.line);
	}
	return hits;
};

// Prettier's settings (#125): an `overrides` block, an ignore-like key or `requirePragma` (which
// formats only files that ask for it) narrows the check, and so does dropping a plugin such as the
// import sorter. A new one is reported whole, in `configLoosening`; a moved one in the guard's
// loop, before prose files are skipped.
const prettierLoosening = (f) => {
	const hits = [];
	for (const a of f.added)
		if (/overrides|ignore|exclude|requirePragma|skip|disable/i.test(a.text)) hits.push(a.line);
	const plugins = (lines) =>
		new Set(
			lines.flatMap((l) =>
				[...l.text.matchAll(/["']([^"']*prettier-plugin[^"']*)["']/g)].map((m) => m[1]),
			),
		);
	const kept = plugins(f.added);
	for (const r of f.removed)
		if ([...plugins([r])].some((p) => !kept.has(p))) hits.push(`${r.line} (old)`);
	return hits;
};

// Scanner, mutation, Lighthouse and Fallow configs: an added line that allows, ignores, excludes,
// disables, skips or turns something off or down to a warning. A Fallow line that only drops
// `ignore*` entries tightens instead (#667).
const scannerLoosening = (f, { mergeBase, newLines }) => {
	const narrowed = /fallow/.test(basename(f.path))
		? narrowedIgnores(f.removed, oldContent(mergeBase, f.oldPath ?? f.path) ?? [], newLines())
		: () => false;
	return f.added
		.filter(
			(a) =>
				/allowlist|ignore|exclude|disable|skip|\boff\b|["']warn["']/i.test(a.text) &&
				!narrowed(a.text),
		)
		.map((a) => a.line);
};

// The lines added inside an array under `key` in the file as it is now.
const addedUnder = (f, key, now) =>
	f.added.filter((a) => enclosingKey(now, a.line) === key).map((a) => a.line);

const vitestLoosening = (f, { mergeBase, newLines }) => {
	if (f.status === "added") return [];
	const before = oldContent(mergeBase, f.oldPath) ?? [];
	return [
		...addedUnder(f, "exclude", newLines()),
		...f.removed
			.filter((r) => enclosingKey(before, r.line) === "include")
			.map((r) => `${r.line} (old)`),
	];
};

const eslintLoosening = (f, { newLines }) => {
	const hits = f.added.filter((a) => RULE_OFF.test(a.text)).map((a) => a.line);
	if (f.status === "added") return hits;
	const now = newLines();
	hits.push(...addedUnder(f, "ignores", now));
	// A line gone from the file turns off what it held, a selector of the floor's lists included,
	// with no "error" on it (review of #135). Comments and blank lines hold nothing.
	const kept = new Set(now.map((l) => l.trim()));
	const holdsCode = (t) => t !== "" && !/^(\/\/|\/\*|\*)/.test(t);
	for (const r of f.removed)
		if (
			/configs\.|["']error["']/.test(r.text) ||
			(holdsCode(r.text.trim()) && !kept.has(r.text.trim()))
		)
			hits.push(`${r.line} (old)`);
	return hits;
};

// A new tsconfig's strictness, through `extends`, is read with the TypeScript API since #135
// (tests/tsconfigs.test.mjs); the lines below report a strict option relaxed in the diff.
const tsconfigLoosening = (f, { newLines }) => {
	const hits = [];
	const addedTrue = new Set(
		f.added
			.map((a) => STRICT_KEYS.exec(a.text))
			.filter((m) => m?.[2] === "true")
			.map((m) => m[1]),
	);
	for (const a of f.added) {
		const m = STRICT_KEYS.exec(a.text);
		const loosens =
			m && (/^allowUnre|^allowUnused/.test(m[1]) ? m[2] === "true" : m[2] === "false");
		if (loosens) hits.push(a.line);
	}
	for (const r of f.removed) {
		const m = STRICT_KEYS.exec(r.text);
		if (m?.[2] === "true" && !/^allow/.test(m[1]) && !addedTrue.has(m[1]))
			hits.push(`${r.line} (old)`);
	}
	if (f.status !== "added") hits.push(...addedUnder(f, "exclude", newLines()));
	return hits;
};

// The config families by file name, in order: the first that matches checks the file.
const FAMILIES = [
	[(name) => /^\.(gitleaks|semgrep|prettier)ignore$/.test(name), ignoreFileLoosening],
	[(name) => PRETTIER_CONFIG.test(name), prettierLoosening],
	[
		(name) =>
			/^(\.gitleaks\.toml|osv-scanner\.toml|stryker\.(conf|config)\..+|\.?lighthouserc(\..+)?|\.?fallowrc(\..+)?|\.?fallow\.(toml|json|jsonc))$/.test(
				name,
			),
		scannerLoosening,
	],
	[(name) => /^vitest\.config\./.test(name), vitestLoosening],
	[(name) => /^eslint\.config\./.test(name), eslintLoosening],
	[(name) => /^tsconfig.*\.json$/.test(name), tsconfigLoosening],
];

export const configLoosening = (f, mergeBase) => {
	const name = basename(f.path);
	if (PRETTIER_CONFIG.test(name) && f.status === "added") return ["file"];
	const hits = FORMATTED_CONFIG.test(name) && f.status !== "added" ? commentedOut(f) : [];
	const ctx = { mergeBase, newLines: () => readFileSync(f.path, "utf8").split("\n") };
	const family = FAMILIES.find(([matches]) => matches(name));
	if (family) hits.push(...family[1](f, ctx));
	if (!isProse(f.path))
		for (const a of f.added) if (/\bdisableRules\b/.test(a.text)) hits.push(a.line);
	return hits;
};
