// The lane rules (#544), sourced by .github/scripts/open-pr.sh, pr-draft.sh and
// scripts/open-pr.sh: each case sources the module in a fresh bash and calls one function.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const MODULE = fileURLToPath(new URL("../lib/lane-rules.sh", import.meta.url));

// Runs `fn args...` with the module sourced; args reach bash as positional parameters, never as code.
function call(fn, ...args) {
	const res = spawnSync("bash", ["-c", 'set -euo pipefail; . "$0"; "$@"', MODULE, fn, ...args], {
		encoding: "utf8",
	});
	return { code: res.status, out: res.stdout, err: res.stderr };
}

describe("is_lane", () => {
	it.each([
		"336-open-pr",
		"101-103-setup-wizards-2",
		"claude/lanes-pr-sunny-factory-mdcucg",
		"claude/a.b_c-d",
	])("accepts %j", (branch) => {
		expect(call("is_lane", branch).code).toBe(0);
	});

	it.each([
		"main",
		"",
		"prototype/persistence",
		"336_open",
		"-336-x",
		"336-Open",
		"claude/..",
		"claude/.",
		"claude/a b",
	])("refuses %j", (branch) => {
		expect(call("is_lane", branch).code).toBe(1);
	});
});

describe("lane_label_ok", () => {
	it.each(["review:admin", "area:ci-cd", "a.b_c"])("accepts %j", (label) => {
		expect(call("lane_label_ok", label).code).toBe(0);
	});

	it.each(["..", ".", "a b", "", "a/b"])("refuses %j", (label) => {
		expect(call("lane_label_ok", label).code).toBe(1);
	});
});

describe("lane_request_problem", () => {
	const ok = ["336-a", "main", "feat(ci): x (#336)", "Closes #336."];

	it("prints nothing for a request that passes, labels included", () => {
		const r = call("lane_request_problem", ...ok, "review:admin", "area:ci-cd");
		expect(r).toEqual({ code: 0, out: "", err: "" });
	});

	it("takes a lane branch as the base", () => {
		expect(call("lane_request_problem", "336-b", "336-a", ...ok.slice(2)).out).toBe("");
	});

	it.each([
		[["main", "main"], "never from main: the workflow never opens a PR from main"],
		[
			["feature/z", "main"],
			"the branch 'feature/z' isn't a lane branch (<N>-<slug> or claude/<name>)",
		],
		[["claude/..", "main"], "the branch 'claude/..' isn't a lane branch"],
		[["336-a", "feature/z"], "the base feature/z isn't main or a lane branch"],
		[["336-a", "336-a"], "a PR can't go onto itself"],
	])("refuses the branch and base %j", ([branch, base], why) => {
		const r = call("lane_request_problem", branch, base, ...ok.slice(2));
		expect(r.code).toBe(0);
		expect(r.out).toContain(why);
	});

	it.each([
		["  ", "x", "no title"],
		["x".repeat(257), "x", "the title is over 256 characters"],
		["x", "x".repeat(65537), "the body is over 65536 characters, GitHub's limit"],
	])("refuses a title or body past the limits", (title, body, why) => {
		expect(call("lane_request_problem", "336-a", "main", title, body).out).toBe(why);
	});

	it("takes a title and body exactly at the limits", () => {
		expect(
			call("lane_request_problem", "336-a", "main", "x".repeat(256), "x".repeat(65536)).out,
		).toBe("");
	});

	it.each(["..", ".", "a b"])("refuses the label %j", (label) => {
		const r = call("lane_request_problem", ...ok, "review:admin", label);
		expect(r.out).toBe(`${label} is not a label name here`);
	});
});
