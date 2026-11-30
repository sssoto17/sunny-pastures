import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { evaluate, yamlValue } from "./gh-expr.mjs";
import { stripComments } from "./workflow-step.mjs";

// #483: no twin of a required check cancels another. The workflows that write required checks
// through their jobs (ruleset `main checks`) key their concurrency group by PR number, head SHA and
// event action, and never cancel a running run, so two events on one head both report.
const DIR = new URL("../../workflows/", import.meta.url);
const WORKFLOWS = ["ci", "pr-body", "security"];

const HEAD = "a".repeat(40);
const pull = (workflow, action, sha = HEAD) => ({
	workflow,
	event_name: "pull_request",
	sha: "f".repeat(40), // the merge commit GitHub makes for a pull_request event
	event: { action, pull_request: { number: 478, head: { sha } } },
});

describe.each(WORKFLOWS)("%s.yml's concurrency (#483)", (name) => {
	const yml = stripComments(readFileSync(new URL(`${name}.yml`, DIR), "utf8"));
	const at = yml.indexOf("\nconcurrency:\n");
	const group = (github) => evaluate(yamlValue(yml, "group", { indent: 2, from: at }), { github });

	it("has one workflow-level group and never cancels a running run", () => {
		expect(at).toBeGreaterThan(-1);
		expect(yml).not.toMatch(/cancel-in-progress/);
	});

	it.each([
		["a push and a body edit", "synchronize", "edited"],
		["the open and the ready mark", "opened", "ready_for_review"],
	])("puts %s on one head in groups of their own", (_n, a, b) => {
		expect(group(pull(name, a))).not.toBe(group(pull(name, b)));
	});

	it("puts two heads of one PR in groups of their own", () => {
		expect(group(pull(name, "synchronize"))).not.toBe(
			group(pull(name, "synchronize", "b".repeat(40))),
		);
	});

	it("keys the group by the PR, its head and the event", () => {
		expect(group(pull(name, "edited"))).toBe(`${name}-478-${HEAD}-edited`);
	});

	it("gives each push to main a group of its own", () => {
		const push = (sha) => ({ workflow: name, event_name: "push", sha, event: {} });
		expect(group(push(HEAD))).toBe(`${name}-${HEAD}-${HEAD}-push`);
		expect(group(push(HEAD))).not.toBe(group(push("b".repeat(40))));
	});
});

describe("pr-body.yml's triggers (#483)", () => {
	const yml = stripComments(readFileSync(new URL("pr-body.yml", DIR), "utf8"));

	it("still runs on a body edit, which a push needn't follow", () => {
		expect(yml).toMatch(
			/^ {4}types: \[opened, edited, synchronize, reopened, ready_for_review\]$/m,
		);
	});
});
