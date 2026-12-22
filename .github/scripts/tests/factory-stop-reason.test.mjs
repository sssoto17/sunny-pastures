import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { describeStop, reportedStop } from "../factory-stop-reason.mjs";

const SCRIPT = fileURLToPath(new URL("../factory-stop-reason.mjs", import.meta.url));
const CLAIM = "2026-12-05T22:25:00Z";
const URL_1 = "https://github.com/o/r/issues/42#issuecomment-1";

const comment = (body, over = {}) => ({
	body,
	author_association: "OWNER",
	updated_at: "2026-12-05T22:57:12Z",
	html_url: URL_1,
	...over,
});
const plan = (stop, over) =>
	comment(`**Factory plan**\n\n- [ ] A step\n\n**Report**\n- Mode: issue 42\n${stop}\n`, over);

describe("reportedStop", () => {
	// The spellings runs have used: #1321, #1015, #859 and #862.
	it.each([
		["**Report**", "- **Stop reason:** over the split size"],
		["**Report**", "- Stop reason: over the split size"],
		["## Report", "- **Stop:** over the split size"],
		["## Report", "- Stop: over the split size"],
	])("reads the stop line under %s written as %j", (heading, line) => {
		expect(reportedStop(`**Factory plan**\n\n${heading}\n- Mode: issue\n${line}\n- Notes: x`)).toBe(
			"over the split size",
		);
	});

	it("reads a reason that goes on over more lines and nested items, up to the next item", () => {
		const body =
			"## Report\r\n- Stop: over the split size;\r\n  cut:\r\n  - part 1\r\n  - part 2\r\n- Notes: x";
		expect(reportedStop(body)).toBe("over the split size; cut: - part 1 - part 2");
	});

	it.each([
		["the run stopped for no reason", "## Report\n- Stop reason: none; PR #1059 opened"],
		["the report has no stop line", "## Report\n- Mode: issue"],
		["there is no report, only a todo about one", "- Stop: the list\n- [ ] Write the Report"],
	])("is null when %s", (_n, body) => {
		expect(reportedStop(body)).toBeNull();
	});
});

describe("describeStop", () => {
	it("quotes the question when triage stopped the run before a plan", () => {
		const body =
			"**Factory: needs decision**\n\nWhich one,\n(a) or (b)?\n\nThe factory stopped before planning (`/factory issue 42`).";
		expect(describeStop([comment(body)], CLAIM)).toBe(
			`Stop reason, from the run's [question](${URL_1}):\n\n\`\`\`text\nneeds decision: Which one, (a) or (b)?\n\`\`\``,
		);
	});

	it("reads the newest of the run's comments", () => {
		const old = plan("- Stop: older", { updated_at: "2026-12-05T22:30:00Z" });
		expect(describeStop([plan("- Stop: newer"), old], CLAIM)).toContain("text\nnewer\n");
	});

	it.each([
		["last edited before the run was claimed", { updated_at: "2026-12-05T22:24:59Z" }],
		["by a stranger", { author_association: "NONE" }],
	])("never quotes a plan comment %s", (_n, over) => {
		expect(describeStop([plan("- Stop: not this run's", over)], CLAIM)).toBe(
			"The run left no reason on this issue: only its routine session shows why it ended.",
		);
	});

	it("links the plan comment when its report gives no reason", () => {
		expect(describeStop([plan("- Stop reason: none")], CLAIM)).toBe(
			`The run recorded no stop reason in its [plan comment](${URL_1}).`,
		);
	});

	it("cuts the reason at 500 characters, in a fence its own backticks can't close", () => {
		const text = describeStop([plan(`- Stop: \`\`\`x\`\`\` ${"y".repeat(600)}`)], CLAIM);
		const [open, quoted, close] = text.split("\n").slice(-3);
		expect([open, close]).toEqual(["````text", "````"]);
		expect(quoted).toHaveLength(501);
		expect(quoted.endsWith("y…")).toBe(true);
	});
});

describe("factory-stop-reason.mjs", () => {
	const cli = (input, SINCE) =>
		spawnSync("node", [SCRIPT], {
			input,
			encoding: "utf8",
			env: { PATH: process.env.PATH, SINCE },
		});

	it("prints the Markdown for the comments on stdin", () => {
		const r = cli(JSON.stringify([plan("- Stop: over the split size")]), CLAIM);
		expect([r.status, r.stderr]).toEqual([0, ""]);
		expect(r.stdout).toContain("over the split size");
	});

	it.each([
		["comments that aren't JSON", "nope", CLAIM],
		["a SINCE that isn't a time", "[]", "yesterday"],
	])("fails on %s", (_n, input, since) => {
		const r = cli(input, since);
		expect([r.status, r.stdout]).toEqual([1, ""]);
		expect(r.stderr).toMatch(/^factory-stop-reason: /);
	});
});
