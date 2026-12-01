// code-text.mjs: reading JS, TS and JSON source as text for the floor guard (#530): where strings,
// templates, regex literals and comments start and end, a file's code with its formatting removed
// (#138), and its lines with comments blanked out (#531). Each fails closed: null when it can't
// tell.

// After a line break these end a statement (JavaScript's restricted productions): `return⏎x` isn't
// `return x`, so a break there can't be formatting (spec review of #141).
const RESTRICTED = /\b(return|throw|break|continue|yield)$/;
// The end (exclusive) of the string or template literal that opens at `i`, honouring escapes and a
// template's `${…}`, which may hold strings and templates of its own; -1 when it doesn't close. A
// scan that stopped at the next quote misread escaped quotes (spec review of #141).
const stringEnd = (text, i) => {
	const quote = text[i];
	let j = i + 1;
	while (j < text.length) {
		const c = text[j];
		if (c === "\\") j += 2;
		else if (c === quote) return j + 1;
		else if (quote !== "`" && c === "\n") return -1;
		else if (quote === "`" && c === "$" && text[j + 1] === "{") {
			j = expressionEnd(text, j + 2);
			if (j === -1) return -1;
		} else j++;
	}
	return -1;
};
// The value of a quoted string's body, with its escapes decoded as JavaScript (and JSON) decode
// them; null for an escape it can't read, which then can't be judged.
const ESCAPES = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", 0: "\0" };
const stringValue = (body) => {
	let value = "";
	for (let k = 0; k < body.length; k++) {
		if (body[k] !== "\\") {
			value += body[k];
			continue;
		}
		const e = body[++k];
		if (e === undefined) return null;
		if (e === "\n") continue; // a line continuation
		const hex =
			e === "x"
				? /^[0-9a-f]{2}/i.exec(body.slice(k + 1))
				: e === "u"
					? /^(?:[0-9a-f]{4}|\{[0-9a-f]{1,6}\})/i.exec(body.slice(k + 1))
					: null;
		if (e === "x" || e === "u") {
			if (!hex) return null;
			value += String.fromCodePoint(parseInt(hex[0].replace(/[{}]/g, ""), 16));
			k += hex[0].length;
		} else if (e === "0" && /[0-9]/.test(body[k + 1] ?? ""))
			return null; // a legacy octal escape
		else value += ESCAPES[e] ?? e;
	}
	return value;
};
// The end (exclusive) of a template's `${…}` expression that starts at `j`; -1 when it doesn't close.
const expressionEnd = (text, j) => {
	let depth = 1;
	while (j < text.length) {
		const c = text[j];
		if (c === "'" || c === '"' || c === "`") {
			j = stringEnd(text, j);
			if (j === -1) return -1;
			continue;
		}
		if (c === "{") depth++;
		else if (c === "}" && --depth === 0) return j + 1;
		j++;
	}
	return -1;
};
// A file's code with its formatting removed:
// - whitespace outside strings, except one space between two words;
// - a quoted string read as its value, so its quotes and escapes don't matter;
// - trailing commas before a closing bracket.
// Comments and template text stay exact, and the code inside a template's `${…}` is normalized
// too. Null when the formatting can't be judged: a `/` that opens no comment (a regex or a
// division), an unclosed string or comment, or a line break that could end a statement.
export const normalizeCode = (text) => {
	let out = "";
	let i = 0;
	let gap = false; // whitespace was skipped since the last character kept
	let broke = false; // and it held a line break
	while (i < text.length) {
		const c = text[i];
		if (/\s/.test(c)) {
			gap = true;
			if (c === "\n") broke = true;
			i++;
			continue;
		}
		if (broke && (RESTRICTED.test(out) || /^(\+\+|--)/.test(text.slice(i)))) return null;
		// Whitespace between two word characters is a separator, not formatting (`new Foo` isn't
		// `newFoo`), so one space stays. A trailing comma goes only outside strings, here at the
		// closing bracket (doubt pass on #138).
		if (gap && /[\w$]/.test(c) && /[\w$]$/.test(out)) out += " ";
		gap = false;
		broke = false;
		if (/[\]})]/.test(c) && out.endsWith(",")) out = out.slice(0, -1);
		if (c === "/" && text[i + 1] === "/") {
			const end = text.indexOf("\n", i);
			const stop = end === -1 ? text.length : end;
			out += `${text.slice(i, stop).trimEnd()}\n`;
			i = stop;
			continue;
		}
		if (c === "/" && text[i + 1] === "*") {
			const end = text.indexOf("*/", i + 2);
			if (end === -1) return null;
			out += text.slice(i, end + 2);
			i = end + 2;
			continue;
		}
		if (c === "/") return null;
		if (c === "`") {
			// A template literal: its text stays exactly as written, and each `${…}` expression is
			// normalized like any other code, since a formatter re-quotes strings inside it.
			const end = stringEnd(text, i);
			if (end === -1) return null;
			let token = "`";
			let j = i + 1;
			while (j < end - 1) {
				if (text[j] === "\\") {
					token += text.slice(j, j + 2);
					j += 2;
				} else if (text[j] === "$" && text[j + 1] === "{") {
					const close = expressionEnd(text, j + 2);
					const inner = normalizeCode(text.slice(j + 2, close - 1));
					if (inner === null) return null;
					token += `\${${inner}}`;
					j = close;
				} else token += text[j++];
			}
			out += `${token}\``;
			i = end;
			continue;
		}
		if (c === "'" || c === '"') {
			// A plain string compares by its value, so its quotes and escapes don't matter: `'it\'s'` and
			// `"it's"` are the same string, and so are `'^(\\./)'` and `"^(\\./)"`.
			const end = stringEnd(text, i);
			if (end === -1) return null;
			const value = stringValue(text.slice(i + 1, end - 1));
			if (value === null) return null;
			out += JSON.stringify(value);
			i = end;
			continue;
		}
		out += c;
		i++;
	}
	// A comma at the very end sits outside any string, since a string ends with its quote.
	return out.endsWith(",") ? out.slice(0, -1) : out;
};
// After these, a `/` opens a regex literal; after anything else it's a division.
const REGEX_BEFORE =
	/^$|^[(,=:[!&|?{};]$|^(return|typeof|case|do|else|in|of|void|yield|await|delete|throw|new)$/;
// The comments in a file's code, as { start, end, block } character ranges, skipping strings,
// templates and regex literals; null when it can't tell where one starts or ends.
const commentRanges = (text) => {
	const ranges = [];
	let prev = ""; // the last word or character of code, to tell a regex literal from a division
	for (let i = 0; i < text.length;) {
		const comment = commentAt(text, i);
		if (comment === null) return null;
		if (comment) {
			ranges.push(comment);
			i = comment.end;
			continue;
		}
		const token = tokenAt(text, i, prev);
		if (token === null) return null;
		({ end: i, prev } = token);
	}
	return ranges;
};
// The comment that starts at `i`: a range, undefined when none starts there, null when a block
// comment never ends.
const commentAt = (text, i) => {
	if (text[i] !== "/" || (text[i + 1] !== "/" && text[i + 1] !== "*")) return undefined;
	if (text[i + 1] === "/") {
		const nl = text.indexOf("\n", i);
		return { start: i, end: nl === -1 ? text.length : nl, block: false };
	}
	const close = text.indexOf("*/", i + 2);
	return close === -1 ? null : { start: i, end: close + 2, block: true };
};
// The code token at `i` (a string, template, regex literal, word or character): where it ends and
// what `prev` becomes, or null when it can't tell where it ends. Whitespace keeps `prev`.
const tokenAt = (text, i, prev) => {
	const c = text[i];
	if (/\s/.test(c)) return { end: i + 1, prev };
	if (c === "'" || c === '"' || c === "`") {
		const end = stringEnd(text, i);
		return end === -1 ? null : { end, prev: c };
	}
	if (/[\w$]/.test(c)) {
		const word = /^[\w$]+/.exec(text.slice(i))[0];
		return { end: i + word.length, prev: word };
	}
	if (c === "/" && REGEX_BEFORE.test(prev)) {
		const regex = /^\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/.exec(text.slice(i));
		return regex ? { end: i + regex[0].length, prev: "/" } : null;
	}
	return { end: i + 1, prev: c };
};
// The block comments in a file's code, as [first line, last line]; null when it can't be scanned.
export const blockComments = (text) => {
	const ranges = commentRanges(text);
	if (ranges === null) return null;
	const lineAt = (at) => text.slice(0, at).split("\n").length;
	return ranges.filter((r) => r.block).map((r) => [lineAt(r.start), lineAt(r.end)]);
};
// A file's lines with every comment blanked out and strings kept (#531), so an assertion turned
// into a comment stops counting; null when the file can't be scanned.
export const codeLines = (text) => {
	const ranges = commentRanges(text);
	if (ranges === null) return null;
	let out = "";
	let at = 0;
	for (const r of ranges) {
		out += text.slice(at, r.start) + text.slice(r.start, r.end).replace(/[^\n]/g, " ");
		at = r.end;
	}
	return (out + text.slice(at)).split("\n");
};
