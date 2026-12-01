// rules.mjs: CONSTRAINTS.md parsed into rules for the floor guard (#132, #530): micromark with GFM
// turns the file into blocks, and every table row, list item and paragraph becomes a rule with its
// section, key and cells.
import { parse, postprocess, preprocess } from "micromark";
import { gfm } from "micromark-extension-gfm";

// CONSTRAINTS.md rules. The file is compared as a whole, before and after: every table row, list
// item (with its continuation lines) and paragraph is a rule. Rows and list items pair by section
// and key (first cell, or the text before the first colon); paragraphs pair with the most similar
// paragraph in the same section. Numbers carry a direction read from the words around them.
// The file is read with micromark and its GFM extension (#132), so the guard sees the blocks GitHub
// renders: fences, HTML blocks, block quotes, list items, headings and GFM tables are the parser's,
// not a line reader's. The guard turns the parser's events into a small tree of block nodes.
const blockTree = (text) => {
	const root = { type: "root", children: [] };
	const stack = [root];
	const events = postprocess(
		parse({ extensions: [gfm()] })
			.document()
			.write(preprocess()(text, undefined, true)),
	);
	for (const [kind, token] of events) {
		if (kind === "exit") {
			stack.pop();
			continue;
		}
		const node = { type: token.type, start: token.start, end: token.end, children: [] };
		stack.at(-1).children.push(node);
		stack.push(node);
	}
	return root;
};
// HTML elements that have no closing tag, so they never hold what follows them.
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;
// The tags in a piece of HTML, in order: +1 for an element it opens, -1 for one it closes. Tags in
// a comment don't count, so `<!-- </details> -->` closes nothing (review of #265). HTML ignores a
// self-closing slash on any other element, so `<details/>` opens one too (review, #259). Inline
// HTML counts only block elements (CommonMark's HTML block type 6): the end of its paragraph
// closes an inline one such as `<span>`. That's stricter than the browser on purpose: an inline
// `<p>`, `<td>` or `<summary>` blocks a waiver though the table renders outside it. It blocks more
// waivers, never fewer.
const BLOCK =
	/^(address|article|aside|blockquote|body|caption|center|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frameset|h[1-6]|head|header|html|iframe|legend|li|main|menu|nav|noframes|ol|optgroup|option|p|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|ul)$/i;
const tagsOf = (block, inline = false) =>
	// One scan finds comments and tags together, so a tag that starts before a `<!--` (in an
	// attribute, `<details title="<!--">`) is still a tag (review of #265).
	[...block.matchAll(/<!--[\s\S]*?(?:-->|$)|<(\/?)([A-Za-z][\w-]*)(?:\s[^>]*?)?\/?>/g)]
		.filter((m) => m[2] && !VOID.test(m[2]) && (!inline || BLOCK.test(m[2])))
		.map((m) => ({ name: m[2].toLowerCase(), step: m[1] ? -1 : 1 }));
// Whether an element is still open at `line`, after all the HTML above it: blocks and inline
// HTML, in any section, so a `<details>` above the heading or inside a paragraph counts too.
export const insideHtml = (html, line) => {
	const depth = new Map();
	for (const h of html.filter((x) => x.line < line))
		for (const t of h.tags) depth.set(t.name, Math.max(0, (depth.get(t.name) ?? 0) + t.step));
	return [...depth.values()].some((d) => d > 0);
};
const HEADINGS = new Set(["atxHeading", "setextHeading"]);
const LISTS = new Set(["listOrdered", "listUnordered"]);
// The tokens between a container's blocks: line ends and the indent or marker before a line.
const BETWEEN = new Set(["lineEnding", "lineEndingBlank", "linePrefix", "listItemIndent"]);
export const parseRules = (lines) => {
	const source = lines.map((l = "") => l).join("\n");
	// Where each line ends in the source, so a list item's text runs to the end of its last line.
	let offset = -1;
	const lineEnds = lines.map((l = "") => (offset += l.length + 1));
	const rules = [];
	// Every heading in order, so a caller can tell the first `## Exceptions` from a later one. A
	// heading inside a list item or a block quote is `nested`: it starts no section.
	const headings = [];
	// The elements each piece of HTML opens and closes, block or inline: a table after an element
	// left open, such as `<details>` and a blank line, renders inside it.
	const html = [];
	let section = "";
	let sectionNo = 0;
	const text = (n) => source.slice(n.start.offset, n.end.offset);
	const child = (n, type) => n?.children.find((c) => c.type === type);
	const span = (n) => lines.slice(n.start.line - 1, n.end.line).join("\n");
	const ruleOf = (n, kind) => ({
		kind,
		section,
		sectionNo,
		key: null,
		line: n.start.line,
		end: n.end.line,
		text: span(n),
	});
	const heading = (n, nested) => {
		const atx = n.type === "atxHeading";
		const words = child(n, atx ? "atxHeadingText" : "setextHeadingText");
		const title = words
			? text(words)
					.split("\n")
					.map((s) => s.trim())
					.join(" ")
			: "";
		const marks = text(child(n, atx ? "atxHeadingSequence" : "setextHeadingLine"));
		const level = atx ? marks.length : marks.trim()[0] === "=" ? 1 : 2;
		const no = headings.push({ no: headings.length + 1, level, title, line: n.start.line, nested });
		if (!nested) [section, sectionNo] = [title, no];
	};
	// A GFM table: its header cells, then one row rule per body row. `topLevel` is false for a table
	// in a list item. A row's text is its whole source line, as the Exceptions reader expects.
	const table = (n, topLevel) => {
		const cells = (row) =>
			row.children
				.filter((c) => c.type === "tableHeader" || c.type === "tableData")
				.map((c) => child(c, "tableContent"))
				.map((content) => (content ? text(content).trim() : ""));
		const headers = cells(child(child(n, "tableHead"), "tableRow"));
		const header = { line: n.start.line, text: lines[n.start.line - 1], topLevel };
		const body = child(n, "tableBody")?.children.filter((c) => c.type === "tableRow") ?? [];
		return body.map((row) => {
			const c = cells(row);
			const r = ruleOf(row, "row");
			return { ...r, key: c[0], text: lines[row.start.line - 1], cells: c, headers, table: header };
		});
	};
	// A block inside a list item or a block quote, and the blocks inside it: a heading there is
	// nested, and a table's rows go to `found`.
	const nestedBlock = (n, found) => {
		if (HEADINGS.has(n.type)) heading(n, true);
		else if (n.type === "table") found.push(...table(n, false));
		else for (const c of n.children) nestedBlock(c, found);
	};
	// A list: one item rule per item, from its marker to its last line that isn't blank. Rows of a
	// table inside an item follow the item.
	const list = (n) => {
		let item = null;
		let nested = [];
		const close = () => {
			if (!item) return;
			const { from, ...rule } = item;
			rule.text = source.slice(from, lineEnds[rule.end - 1]);
			// A label before a colon ("**Split size:** …") keys the item; without one it pairs by
			// similarity, like a paragraph, so a comma edit isn't a removed rule.
			const label = /^([^:\n]{1,60}):/.exec(rule.text.replace(/\*\*/g, ""));
			rules.push({ ...rule, key: label ? label[1].trim() : null });
			rules.push(...nested);
			[item, nested] = [null, []];
		};
		for (const c of n.children) {
			if (c.type === "listItemPrefix") {
				close();
				item = { ...ruleOf(c, "item"), from: c.end.offset };
			} else if (item && !BETWEEN.has(c.type)) {
				item.end = Math.max(item.end, c.end.line);
				nestedBlock(c, nested);
			}
		}
		close();
	};
	const tree = blockTree(source);
	for (const n of tree.children) {
		if (HEADINGS.has(n.type)) heading(n, false);
		else if (n.type === "content")
			rules.push(...n.children.filter((c) => !BETWEEN.has(c.type)).map((c) => ruleOf(c, "para")));
		else if (n.type === "table") rules.push(...table(n, true));
		else if (LISTS.has(n.type)) list(n);
		// A block quote or a footnote reads as one paragraph, as the line reader read a quote.
		else if (n.type === "blockQuote" || n.type === "gfmFootnoteDefinition") {
			rules.push(ruleOf(n, "para"));
			nestedBlock(n, []);
		}
	}
	// Only HTML at the top level can stay open past its block: a list item, block quote, heading
	// or table cell closes what was opened inside it. So the HTML blocks at the top level count, and
	// the inline HTML of top-level paragraphs.
	const inlineHtml = (n) =>
		n.type === "htmlText" ? [n] : n.children.flatMap((c) => inlineHtml(c));
	for (const n of tree.children) {
		const found = n.type === "htmlFlow" ? [n] : n.type === "content" ? inlineHtml(n) : [];
		for (const h of found)
			if (!/^\s*<!--/.test(text(h)))
				html.push({ line: h.start.line, tags: tagsOf(text(h), h.type === "htmlText") });
	}
	rules.headings = headings;
	rules.html = html;
	return rules;
};
export const words = (t) => new Set(t.toLowerCase().match(/[a-z]{3,}/g) ?? []);
