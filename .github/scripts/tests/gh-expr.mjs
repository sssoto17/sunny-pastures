// Test helper: evaluates the part of GitHub Actions' expression language the factory's workflows
// use, so a test can run a workflow's `if:`, `run-name:` or concurrency group on an event fixture
// rather than match its text (#710). Covered: string, number, true/false/null literals; context
// paths (`github.event.review.state`), a missing one being null; `!`, `==`, `!=`, `&&`, `||` and
// parentheses; `startsWith` and `format`. As GitHub's: `&&` and `||` return an operand, not a
// boolean; `==` compares strings ignoring case; false, 0, '' and null are falsy
// (https://docs.github.com/en/actions/reference/workflows-and-actions/expressions). Anything else
// throws, so a workflow that starts using more fails its test rather than reading wrong.
export const evaluate = (expr, context) => {
	const tokens = tokenize(expr.replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, "$1"));
	let at = 0;
	const peek = () => tokens[at];
	const take = (want) => {
		const t = tokens[at++];
		if (want !== undefined && t?.v !== want) throw new Error(`expected ${want} at ${t?.v}`);
		return t;
	};
	const or = () => {
		let left = and();
		while (peek()?.v === "||") {
			take();
			const right = and();
			left = truthy(left) ? left : right;
		}
		return left;
	};
	const and = () => {
		let left = compare();
		while (peek()?.v === "&&") {
			take();
			const right = compare();
			left = truthy(left) ? right : left;
		}
		return left;
	};
	const compare = () => {
		const left = unary();
		const op = peek()?.v;
		if (op !== "==" && op !== "!=") return left;
		take();
		const same = equal(left, unary());
		return op === "==" ? same : !same;
	};
	const unary = () => {
		if (peek()?.v !== "!") return primary();
		take();
		return !truthy(unary());
	};
	const primary = () => {
		const t = take();
		if (t.kind === "lit") return t.value;
		if (t.v === "(") {
			const v = or();
			take(")");
			return v;
		}
		if (t.kind !== "name") throw new Error(`unexpected ${t.v}`);
		if (peek()?.v === "(") return call(t.v, args());
		return t.v.split(".").reduce((o, k) => (o == null ? null : (o[k] ?? null)), context);
	};
	const args = () => {
		take("(");
		const list = [];
		while (peek()?.v !== ")") {
			list.push(or());
			if (peek()?.v === ",") take();
		}
		take(")");
		return list;
	};
	const value = or();
	if (at !== tokens.length) throw new Error(`unparsed from ${peek().v}`);
	return value;
};

function tokenize(src) {
	const re = /\s*(?:'((?:[^']|'')*)'|(-?\d+(?:\.\d+)?)|(\|\||&&|==|!=|[!(),])|([A-Za-z_][\w.-]*))/y;
	const out = [];
	re.lastIndex = 0;
	while (re.lastIndex < src.trimEnd().length) {
		const m = re.exec(src);
		if (!m) throw new Error(`can't read ${src.slice(re.lastIndex)}`);
		if (m[1] !== undefined) out.push({ kind: "lit", value: m[1].replaceAll("''", "'"), v: m[0] });
		else if (m[2] !== undefined) out.push({ kind: "lit", value: Number(m[2]), v: m[2] });
		else if (m[3] !== undefined) out.push({ kind: "op", v: m[3] });
		else out.push(word(m[4]));
	}
	return out;
}

function word(w) {
	const lits = { true: true, false: false, null: null };
	return Object.hasOwn(lits, w) ? { kind: "lit", value: lits[w], v: w } : { kind: "name", v: w };
}

function call(name, a) {
	if (name === "startsWith") {
		return String(a[0] ?? "")
			.toLowerCase()
			.startsWith(String(a[1] ?? "").toLowerCase());
	}
	if (name === "format")
		return a[0].replace(/\{(\d+)\}/g, (_, i) => String(a[Number(i) + 1] ?? ""));
	throw new Error(`no function ${name}`);
}

function truthy(v) {
	return !(v === false || v === 0 || v === "" || v === null || Number.isNaN(v));
}

function equal(a, b) {
	if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
	return a === b;
}

// Test helper: a folded (`>-`) or plain value of `key:` at `indent` spaces in a workflow, as one
// line, its folded lines joined by spaces: the expression GitHub reads. `from` starts the search.
export const yamlValue = (yml, key, { indent = 0, from = 0 } = {}) => {
	const pad = " ".repeat(indent);
	const lines = yml.slice(from).split("\n");
	const i = lines.findIndex((l) => l.startsWith(`${pad}${key}:`));
	if (i < 0) throw new Error(`no ${key} at indent ${indent}`);
	const inline = lines[i].slice(pad.length + key.length + 1).trim();
	if (inline !== ">-") return inline;
	const body = [];
	for (const l of lines.slice(i + 1)) {
		if (!l.startsWith(`${pad}  `)) break;
		body.push(l.trim());
	}
	return body.join(" ");
};
