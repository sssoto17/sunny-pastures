import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { route } from "../factory-route.mjs";

// The review personas in .claude/agents/ (#709; ADR-0012, D5): Osmani's agents, vendored with a
// pinned header, made read-only by their `tools` line and given this repo's rules in a marked
// section. /factory runs the route's personas that have a file here (factory.md, step 4.5).
const AGENTS = fileURLToPath(new URL("../../../.claude/agents/", import.meta.url));
const READ_ONLY = ["Read", "Grep", "Glob"];
const FRONT_MATTER_KEYS = ["name", "description", "tools"];
// The upstream files' sha256, read off addyosmani/agent-skills at the pinned commits (#709), kept
// here as well as in each header so that a body edit with a matching header edit still fails.
const UPSTREAM_SHA256 = {
	"code-reviewer": "4efbd53e08e57291cc2869865be809897fbe598767600118ec687d00a557fff4",
	"test-engineer": "a7a0b33ec3294da8fb4ee02ed28c665056bafa48982930fe551dcfadda9117af",
	"security-auditor": "66a3f68f1c691b600ddb44e88afb138e239d0572df37be84e1f9a427c887dd0a",
	"accessibility-auditor": "79ddf173a26fc6ec99b94e2d5d0044232a23351b694b27a4572255c1071904b0",
	"web-performance-auditor": "0928b1cf8103262a364bce0c1fc689a918852e2275441f1b2e687adfa1e607e9",
};
const BEGIN = "<!-- sunny-pastures: begin.";
const END = "<!-- sunny-pastures: end.";
// Every area label routes (factory-route.mjs, LABEL_ROWS), so together they pick every persona the
// route can name.
const AREA_LABELS = [
	"area:docs",
	"area:sim",
	"area:ui",
	"area:api",
	"area:db",
	"area:ci-cd",
	"area:tools",
];

const routePersonas = () => route({ mode: "issue", labels: AREA_LABELS }).personas;
const personaFiles = () =>
	existsSync(AGENTS)
		? readdirSync(AGENTS)
				.filter((f) => f.endsWith(".md"))
				.map((f) => f.slice(0, -3))
		: [];
const read = (name) => readFileSync(`${AGENTS}${name}.md`, "utf8");

/** The front matter's lines, split into `#` comment lines (the pinned header) and `key: value`. */
function frontMatter(text) {
	const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
	if (!m) return null;
	const lines = m[1].split("\n");
	const comments = lines.filter((l) => l.startsWith("#"));
	const fields = Object.fromEntries(
		lines
			.filter((l) => !l.startsWith("#"))
			.map((l) => {
				const i = l.indexOf(":");
				return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
			}),
	);
	return { comments: comments.join("\n"), fields };
}

/** The upstream file as it was: the header comments, the `tools` line and the repo section out. */
function upstreamOf(text) {
	const lines = text.split("\n");
	const close = lines.indexOf("---", 1);
	const head = lines
		.slice(0, close + 1)
		.filter((l, i) => i === 0 || i === close || !(l.startsWith("#") || l.startsWith("tools:")));
	const rest = lines.slice(close + 1);
	const begin = rest.findIndex((l) => l.startsWith(BEGIN));
	const end = rest.findIndex((l) => l.startsWith(END));
	// The section sits between the front matter's blank line and the upstream body's: drop it and
	// the blank line after it.
	return [...head, ...rest.slice(0, begin), ...rest.slice(end + 2)].join("\n");
}

function repoSection(text) {
	const begin = text.indexOf(BEGIN);
	const end = text.indexOf(END);
	return begin === -1 || end < begin ? "" : text.slice(begin, end);
}

describe("the review personas", () => {
	it("are the route's personas, one file each and no other", () => {
		expect(routePersonas()).toContain("code-reviewer");
		expect(personaFiles().sort()).toEqual([...routePersonas()].sort());
	});

	describe.each(routePersonas())("%s", (name) => {
		it("is read-only: its tools list holds only Read, Grep and Glob", () => {
			const front = frontMatter(read(name));
			expect(front).not.toBeNull();
			expect(Object.keys(front.fields).sort()).toEqual([...FRONT_MATTER_KEYS].sort());
			expect(front.fields.name).toBe(name);
			const tools = front.fields.tools.split(",").map((t) => t.trim());
			for (const tool of tools) expect(READ_ONLY).toContain(tool);
		});

		it("names its source and version, and the rest is the upstream file unchanged", () => {
			const text = read(name);
			const { comments } = frontMatter(text);
			expect(comments).toContain(`agents/${name}.md`);
			expect(comments).toMatch(/Vendored from addyosmani\/agent-skills, /);
			expect(comments).toMatch(/at commit\s*(?:#\s*)?[0-9a-f]{40}\b/);
			expect(comments).toMatch(/admin, 28 Nov 2026/);
			const sha = /sha256: ([0-9a-f]{64})\./.exec(comments)?.[1];
			expect(sha).toBe(UPSTREAM_SHA256[name]);
			expect(createHash("sha256").update(upstreamOf(text)).digest("hex")).toBe(sha);
		});

		it("is given REVIEW.md, CONSTRAINTS.md and REVIEW.md's report format and severities", () => {
			const section = repoSection(read(name));
			expect(section).toContain("`REVIEW.md` and `CONSTRAINTS.md`");
			expect(section).toContain('REVIEW.md\'s "Report" format');
			expect(section).toMatch(/Required, Optional or Nit/);
			expect(section).toMatch(/`merge`, `merge after fixes` or `don't merge`/);
			expect(section).toContain("scripts/factory/review-merge.sh");
			expect(section).toBe(repoSection(read(routePersonas()[0])));
		});
	});
});
