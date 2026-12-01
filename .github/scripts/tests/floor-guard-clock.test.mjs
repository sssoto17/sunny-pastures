// #830: under CI the floor guard ignores FLOOR_GUARD_TODAY and reads the real date (#99), so a
// floor-guard test that runs it with `GITHUB_ACTIONS: "true"` or `CI: "true"` and an Exceptions row
// that expires soon turns red on that date with no code change. This scans those tests: in every
// test case that passes a CI flag, each YYYY-MM-DD literal must already have passed when this check
// was written (so it stays expired) or lie at FAR_FROM or later (so it never expires), and every
// `row(`/`rowFor(` call must name its expiry as a date literal or `FAR`, since a helper's default
// or another constant is out of sight. Any value of either flag but "false", "0" or "" counts as CI,
// as in the guard. Limits: it reads one case's own text, so a CI env or a fixture row built outside
// the case, or by a helper other than row/rowFor, isn't seen; keep those in the case.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const DIR = fileURLToPath(new URL(".", import.meta.url));
const SELF = "floor-guard-clock.test.mjs";
const PASSED_BEFORE = "2026-12-01"; // the day #830 found the date bomb
const FAR_FROM = "2099-01-01";

const CASE = /^\s*(?:it|test)(?:\.(?:skip|only|concurrent|fails))*(?:\.each\([\s\S]*?\))?\(/gm;
const CI_FLAG = /\b(?:GITHUB_ACTIONS|CI):\s*(?!\s|"(?:false|0|)")/;
const EXPIRY = /^(?:(["'`])\d{4}-\d{2}-\d{2}\1|FAR)$/;

// The arguments of a call whose "(" is at `open`, split at top-level commas; strings and template
// literals are skipped, so their commas and brackets don't count.
const argsAt = (src, open) => {
	const args = [];
	let depth = 0;
	let start = open + 1;
	for (let i = open; i < src.length; i++) {
		const c = src[i];
		if (c === '"' || c === "'" || c === "`") {
			for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++;
		} else if ("([{".includes(c)) depth++;
		else if (")]}".includes(c) && --depth === 0) {
			args.push(src.slice(start, i));
			return args.map((a) => a.trim()).filter(Boolean);
		} else if (c === "," && depth === 1) {
			args.push(src.slice(start, i));
			start = i + 1;
		}
	}
	return args;
};

// The problems in one test file: each names the test case it sits in.
export const clockProblems = (src) => {
	const cases = [...src.matchAll(CASE)];
	const problems = [];
	cases.forEach((m, n) => {
		const body = src.slice(m.index, cases[n + 1]?.index ?? src.length);
		if (!CI_FLAG.test(body)) return;
		const name = /^\s*(["'`])(.*?)\1/.exec(src.slice(m.index + m[0].length))?.[2];
		for (const [date] of body.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g))
			if (date >= PASSED_BEFORE && date < FAR_FROM)
				problems.push(`${name}: ${date} can expire while the guard reads the real date`);
		for (const m of body.matchAll(/\b(row|rowFor)\(/g)) {
			const args = argsAt(body, m.index + m[1].length);
			if (!EXPIRY.test(args[2] ?? ""))
				problems.push(`${name}: ${m[1]}() without a date or FAR as its expiry`);
		}
	});
	return problems;
};

describe("floor-guard tests under CI don't depend on the real date (#830)", () => {
	const files = readdirSync(DIR).filter((f) => /floor.*\.test\.mjs$/.test(f) && f !== SELF);

	it("finds the floor-guard tests", () => {
		expect(files).toContain("floor-guard.test.mjs");
		expect(files).toContain("floor-guard-spent.test.mjs");
	});

	it.each(files)("%s uses no expiry that can pass under CI", (file) => {
		expect(clockProblems(readFileSync(`${DIR}${file}`, "utf8"))).toEqual([]);
	});

	it("catches #830's bomb: a defaulted expiry, and a near date, under Actions", () => {
		const bomb = `
	it("under Actions, warns", () => {
		setup([row("E1", "packages/sim/src/a.ts")], ["packages/sim/src/a.ts"]);
		guard({ ...TODAY, GITHUB_ACTIONS: "true" });
	});
	it("under CI, waives", () => {
		setup([rowFor("silenced-checker", "x", "2027-01-15")]);
		guard({ CI: "true" });
	});
	test.concurrent("under Actions, from a constant", () => {
		setup([row("E1", "x", SOON)]);
		guard({ GITHUB_ACTIONS: "1" });
	});`;
		expect(clockProblems(bomb)).toEqual([
			"under Actions, warns: row() without a date or FAR as its expiry",
			"under CI, waives: 2027-01-15 can expire while the guard reads the real date",
			"under Actions, from a constant: row() without a date or FAR as its expiry",
		]);
	});

	it("allows a far expiry, a date already passed, and any date outside CI", () => {
		const fine = `
	it("under Actions, warns", () => {
		setup([row("E1", \`a, b\`, FAR), rowFor("silenced-checker", "x", "2026-11-01")]);
		guard({ GITHUB_ACTIONS: "true" });
	});
	it.each([["a", 1]])("pinned %s", () => {
		setup([row("E1", "x")], "2026-12-15");
		guard({ FLOOR_GUARD_TODAY: "2026-11-10", GITHUB_ACTIONS: "false" });
	});`;
		expect(clockProblems(fine)).toEqual([]);
	});
});
