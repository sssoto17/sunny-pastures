import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
	classifyCommits,
	compareIssues,
	FACTORY_LABELS,
	HANDOFF_REVIEWERS,
	readTrailer,
	refusal,
	TRAILER_MODES,
} from "../factory-rules.mjs";

const SCRIPT = fileURLToPath(new URL("../factory-rules.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const BOT = "355564973+sunny-factory[bot]@users.noreply.github.com";
const LANE = "lane@example.com";

describe("FACTORY_LABELS", () => {
	it("lists the four states in order: ready, working, review, failed", () => {
		const states = ["ready", "working", "review", "failed"];
		expect(FACTORY_LABELS).toEqual(states.map((s) => `factory:${s}`));
	});

	it("prints the set in order from its labels CLI", () => {
		const out = spawnSync(process.execPath, [SCRIPT, "labels"], { encoding: "utf8" });
		expect(out.status).toBe(0);
		expect(out.stdout).toBe(`${FACTORY_LABELS.join("\n")}\n`);
	});

	it("prints a message's trailer from its trailer CLI, and exits 1 on one without", () => {
		const read = (input) =>
			spawnSync(process.execPath, [SCRIPT, "trailer"], { encoding: "utf8", input });
		expect(read("feat: x\n\nFactory-Run: revise 12\n")).toMatchObject({
			status: 0,
			stdout: "revise 12\n",
		});
		expect(read("feat: x\n\nFactory-Run: rebase 12\n")).toMatchObject({ status: 1, stdout: "" });
	});

	it("refuses an unknown CLI command with exit 2", () => {
		const out = spawnSync(process.execPath, [SCRIPT, "rules"], { encoding: "utf8" });
		expect(out.status).toBe(2);
	});
});

const issue = (fields = {}) => ({
	number: 7,
	author_association: "OWNER",
	labels: [{ name: "factory:ready" }],
	blocked_by: [],
	...fields,
});
const pr = { number: 9, head: { ref: "7-a-slug" } };
const blocked = [{ name: "factory:ready" }, { name: "blocked:decision" }];
const by = "opened by a CONTRIBUTOR, not the owner or a collaborator";
const others = {
	pulls: [{ number: 9, head: { ref: "70-x" } }],
	refs: [{ ref: "refs/heads/77-y" }],
};

describe("refusal", () => {
	it.each([
		["eligible", {}, {}, null],
		["a collaborator's", { author_association: "COLLABORATOR" }, {}, null],
		["a member's", { author_association: "MEMBER" }, {}, null],
		["a contributor's", { author_association: "CONTRIBUTOR" }, {}, by],
		["a blocked:* label", { labels: blocked }, {}, "carries blocked:decision"],
		["unread blockers", { blocked_by: undefined }, {}, "its blockers weren't read"],
		["open blockers", { blocked_by: [3, 4] }, {}, "blocked by #3, #4"],
		["its open PR", {}, { pulls: [pr] }, "has PR #9 from a 7- branch"],
		["its branch", {}, { refs: [{ ref: "refs/heads/7-a-slug" }] }, "has the branch 7-a-slug"],
		["other issues' PR and branch", {}, others, null],
		// Two failing checks: the first in the sweep's order wins (trusted, blocked:*, blockers, PR,
		// branch; #781).
		["CONTRIBUTOR, blocked:*", { author_association: "CONTRIBUTOR", labels: blocked }, {}, by],
		["blocked:*, blockers", { labels: blocked, blocked_by: [3] }, {}, "carries blocked:decision"],
		["blockers, its PR", { blocked_by: [3] }, { pulls: [pr] }, "blocked by #3"],
		["unread blockers, its PR", { blocked_by: null }, { pulls: [pr] }, "its blockers weren't read"],
		[
			"its PR, its branch",
			{},
			{ pulls: [pr], refs: [{ ref: "refs/heads/7-b" }] },
			"has PR #9 from a 7- branch",
		],
	])("%s", (_, fields, data, reason) => {
		expect(refusal(issue(fields), { pulls: [], refs: [], ...data })).toBe(reason);
	});
});

describe("compareIssues", () => {
	const sorted = (list) => [...list].sort(compareIssues).map((i) => i.number);

	it("orders by Priority, P0 first, unset last", () => {
		const list = [{ number: 1 }, { number: 2, priority: "P2" }, { number: 3, priority: "P0" }];
		expect(sorted(list)).toEqual([3, 2, 1]);
	});

	it("orders equal Priorities by Week, earliest first, unset or another title last", () => {
		const list = [
			{ number: 1, priority: "P1", week: "Week 2" },
			{ number: 2, priority: "P1", week: "Wk 10" },
			{ number: 3, priority: "P1", week: "Wk 2" },
			{ number: 4, priority: "P1", week: null },
		];
		expect(sorted(list).slice(0, 2)).toEqual([3, 2]);
	});

	it("orders equal Priorities and Weeks by Size, S, M, L, unset last", () => {
		const list = [
			{ number: 1, size: "L" },
			{ number: 2 },
			{ number: 3, size: "S" },
			{ number: 4, size: "M" },
		];
		expect(sorted(list)).toEqual([3, 4, 1, 2]);
	});

	it("puts Priority above Week and Week above Size", () => {
		const a = { number: 1, priority: "P0", week: "Wk 9", size: "L" };
		const b = { number: 2, priority: "P1", week: "Wk 1", size: "S" };
		const c = { number: 3, priority: "P1", week: "Wk 2", size: "S" };
		expect(sorted([c, b, a])).toEqual([1, 2, 3]);
	});

	it("ties when all three match, leaving the caller's own tiebreakers", () => {
		expect(compareIssues({ number: 1, size: "M" }, { number: 2, size: "M" })).toBe(0);
	});
});

describe("readTrailer", () => {
	it.each([
		["Factory-Run: issue 780", { mode: "issue", issue: 780 }],
		["feat: x (#1)\n\nFactory-Run: revise 1", { mode: "revise", issue: 1 }],
		["fix: y\n\nFactory-Run: conflict 9999999\n", { mode: "conflict", issue: 9999999 }],
		["Factory-Run: issue 0", null],
		["Factory-Run: issue 012", null],
		["Factory-Run: issue 10000000", null],
		["Factory-Run: rebase 780", null],
		["Factory-Run: issue 780 and more", null],
		["see Factory-Run: issue 780", null],
		["factory-run: issue 780", null],
		["", null],
	])("%j → %j", (message, expected) => {
		expect(readTrailer(message)).toEqual(expected);
	});
});

const commit = (message, author = LANE, committer = author) => ({
	sha: "a".repeat(40),
	commit: { message, author: { email: author }, committer: { email: committer } },
});
const [mark, revise, conflict] = ["issue", "revise", "conflict"].map((m) => `Factory-Run: ${m} 7`);

describe("classifyCommits", () => {
	const ours = (subject) => commit(`${subject}\n\n${mark}`);
	it.each([
		["no commits", [], "lane"],
		["the routine's, a merge included", [ours("feat: x"), ours("Merge origin/main (#7)")], "own"],
		[
			"the revise and conflict trailers",
			[commit(`a\n\n${revise}`), commit(`b\n\n${conflict}`)],
			"own",
		],
		["the bot user's", [commit("feat: x", BOT)], "own"],
		["a merge without the trailer", [ours("feat: x"), commit("Merge branch 'main'")], "mixed"],
		["an amended commit that lost it", [ours("feat: x"), commit("feat: x, amended")], "mixed"],
		["an amended commit alone", [commit("feat: x, amended")], "lane"],
		["a lane commit in a factory PR", [ours("feat: x"), commit("fix: y", LANE)], "mixed"],
		["the bot as author, a lane as committer", [commit("feat: x", BOT, LANE)], "mixed"],
		["the trailer not on a line of its own", [commit(`feat: x ${mark}`)], "lane"],
		["a lane's", [commit("feat: x"), commit("fix: y")], "lane"],
	])("%s: %s", (_, commits, kind) => {
		expect(classifyCommits(commits, { botEmail: BOT })).toBe(kind);
	});

	// #781: an unset botEmail would read a commit with no author email as the bot's.
	it.each([undefined, null, ""])("refuses a botEmail of %j", (botEmail) => {
		const noEmail = { commit: { message: "feat: x", author: {}, committer: {} } };
		expect(() => classifyCommits([noEmail], { botEmail })).toThrow(/botEmail/);
		expect(classifyCommits([noEmail], { botEmail: BOT })).toBe("lane");
	});

	it("reads every page as one list: a lane commit on page 2 makes it mixed", () => {
		const page1 = Array.from({ length: 100 }, () => commit(`feat: x\n\n${mark}`));
		const page2 = [commit("fix: a lane's")];
		expect(classifyCommits([...page1, ...page2], { botEmail: BOT })).toBe("mixed");
	});
});

// The hand-off reviewers (#711): the copies the module can't own must name exactly its accounts.
// The relay's run-name and its job's `if` each list them, and the shell scripts in a `reviewers=`
// JSON array.
const HANDOFF_COPIES = [
	".github/scripts/factory-sweep-gather.sh",
	"scripts/factory/revise-findings.sh",
];
const relayLogins = (text) =>
	text
		.split(/\n(?=\S)/)
		.filter((block) => /^(run-name|jobs):/.test(block))
		.map((block) => [...block.matchAll(/review\.user\.login == '([^']+)'/g)].map((m) => m[1]));
const scriptLogins = (text) => {
	const m = /^reviewers='(\[[^']*\])'$/m.exec(text);
	return m ? JSON.parse(m[1]) : null;
};

describe("the hand-off reviewers contract", () => {
	it("names the reviewer and the admin, no one else", () => {
		expect(HANDOFF_REVIEWERS).toEqual(["sunny-reviewer[bot]", "sssoto17"]);
	});

	it("review-handoff.yml's run-name and job name exactly the module's accounts", () => {
		const text = readFileSync(`${ROOT}.github/workflows/review-handoff.yml`, "utf8");
		const lists = relayLogins(text);
		expect(lists).toHaveLength(2);
		for (const list of lists) expect(list).toEqual([...HANDOFF_REVIEWERS]);
	});

	it.each(HANDOFF_COPIES)("%s reads exactly the module's accounts", (path) => {
		expect(scriptLogins(readFileSync(`${ROOT}${path}`, "utf8"))).toEqual([...HANDOFF_REVIEWERS]);
	});

	it("goes red on a copy that adds an account or can't be read", () => {
		const extra = `reviewers='["sunny-reviewer[bot]","sssoto17","someone"]'`;
		expect(scriptLogins(extra)).not.toEqual([...HANDOFF_REVIEWERS]);
		expect(scriptLogins("reviewers=x")).toBeNull();
	});
});

// The finish.sh mode contract (#780, Q2): finish.sh keeps its own trailer checks, the issue run's
// (`$n`) and a PR run's (`$pr`, #711), and the module's grammar must accept every mode they accept.
const FINISH = "scripts/factory/finish.sh";
const finishModes = (text) => {
	const re = /grep -q[a-zA-Z]*x[a-zA-Z]* "Factory-Run: \(?([a-z|]+)\)? \$(?:n|pr)"/g;
	const modes = [...text.matchAll(re)].flatMap((m) => m[1].split("|"));
	return modes.length ? [...new Set(modes)] : null;
};
const unaccepted = (modes) =>
	modes.filter((mode) => readTrailer(`Factory-Run: ${mode} 7`) === null);

describe("the finish.sh mode contract", () => {
	it("reads every mode from finish.sh's trailer checks, each one the grammar accepts", () => {
		const modes = finishModes(readFileSync(`${ROOT}${FINISH}`, "utf8"));
		expect(modes).toEqual(["issue", "revise", "conflict"]);
		expect(unaccepted(modes)).toEqual([]);
		expect(TRAILER_MODES).toEqual(expect.arrayContaining(modes));
	});

	it("goes red when finish.sh accepts a mode the grammar doesn't", () => {
		const text = 'git log -1 --format=%B "$c" | grep -qEx "Factory-Run: (issue|rebase) $n" ||';
		expect(finishModes(text)).toEqual(["issue", "rebase"]);
		expect(unaccepted(finishModes(text))).toEqual(["rebase"]);
	});

	it("reads nothing from a check it can't parse, so the first test fails", () => {
		expect(finishModes('grep -q "Factory-Run"')).toBeNull();
	});
});

// The label literals (#780, Q3): every factory:<x> outside the module must be one it knows.
// factory.yml and factory-gate.sh are left alone (Q1; #715 deletes the gate).
const LITERAL = /\bfactory:([a-z][a-z0-9-]*)/g;
const SCANNED = [".github", "scripts", ".claude", "docs/agents/triage-labels.md"];
const EXCLUDED = new Set(["factory.yml", "factory-gate.sh"]);
const unknownLiterals = (files) =>
	files.flatMap(({ path, text }) =>
		[...text.matchAll(LITERAL)]
			.map((m) => m[0])
			.filter((label) => !FACTORY_LABELS.includes(label))
			.map((label) => `${path}: ${label}`),
	);
const scanned = () => {
	const args = ["ls-files", "-z", "--", ...SCANNED];
	const out = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
	return (
		out.stdout
			.split("\0")
			.filter((p) => p && !EXCLUDED.has(p.split("/").at(-1)))
			// The vendored skills are symlinks (.claude/skills/*): not ours, and not files.
			.filter((p) => lstatSync(`${ROOT}${p}`).isFile())
			.map((path) => ({ path, text: readFileSync(`${ROOT}${path}`, "utf8") }))
	);
};
// The table under "Four states, one at a time": the rows whose first cell is a factory label.
const tableLabels = (text) => [...text.matchAll(/^\| `(factory:[a-z]+)` \|/gm)].map((m) => m[1]);

describe("the factory label literals", () => {
	it("finds no factory:<x> the module doesn't know in the scanned files", () => {
		const files = scanned();
		expect(files.some((f) => f.path === "docs/agents/triage-labels.md")).toBe(true);
		expect(unknownLiterals(files)).toEqual([]);
	});

	it("goes red on an unknown literal, and skips ${factory:-none}", () => {
		const unknown = ["factory", "paused"].join(":");
		const files = [{ path: "x.sh", text: `factory:ready ${unknown} \${factory:-none}` }];
		expect(unknownLiterals(files)).toEqual([`x.sh: ${unknown}`]);
	});

	it("matches the triage-labels.md table, in order", () => {
		const text = readFileSync(`${ROOT}docs/agents/triage-labels.md`, "utf8");
		expect(tableLabels(text)).toEqual(FACTORY_LABELS);
	});

	it("goes red when the table and the module differ", () => {
		const table = "| `factory:ready` | a |\n| `factory:review` | b |\n";
		expect(tableLabels(table)).not.toEqual(FACTORY_LABELS);
	});
});
