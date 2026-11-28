import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readWake } from "../factory-sweep.mjs";
import { evaluate, yamlValue } from "./gh-expr.mjs";
import { runBlock, stripComments } from "./workflow-step.mjs";

// The sweep's triggers (D11) and the review hand-off (#710; ADR-0012, sections 1 and 2): each
// workflow's own expressions, run on event fixtures shaped like GitHub's payloads.
const DIR = new URL("../../workflows/", import.meta.url);
const read = (name) => readFileSync(new URL(name, DIR), "utf8");
const code = stripComments;
const relay = code(read("review-handoff.yml"));
const sweep = code(read("sweep.yml"));

// The events a workflow's `on:` names.
const triggers = (yml) => {
	const block = yml.slice(yml.indexOf("\non:\n") + 5);
	const end = block.search(/^\S/m);
	return [...block.slice(0, end).matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]);
};
// A job's block: from its key to the next job or the end.
const job = (yml, name) =>
	yml.match(new RegExp(`^  ${name}:\\n[\\s\\S]*?(?=^  \\S|(?![\\s\\S]))`, "m"))[0];

// A `pull_request_review: submitted` event as GitHub sends it, trimmed.
const reviewEvent = (state, login, pr = 586) => ({
	event_name: "pull_request_review",
	event: { action: "submitted", review: { state, user: { login } }, pull_request: { number: pr } },
});

describe("the review event never reaches the fire from the PR's ref", () => {
	const all = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f));
	const onReview = all.filter((f) => triggers(code(read(f))).includes("pull_request_review"));

	it("starts only review-handoff.yml among the factory's workflows", () => {
		expect(onReview).toContain("review-handoff.yml");
		expect(triggers(sweep)).not.toContain("pull_request_review");
		expect(triggers(code(read("factory-fire.yml")))).toEqual([
			"workflow_dispatch",
			"workflow_call",
		]);
	});

	it("starts no workflow that enters factory-routine or board, calls the fire or the sweep, or reads a secret", () => {
		for (const f of onReview) {
			const src = code(read(f));
			expect(src, f).not.toMatch(
				/factory-routine|environment:\s*board|factory-fire\.yml|sweep\.yml|secrets\./,
			);
		}
	});

	it("leaves the job in factory-routine reachable only through sweep.yml's fire job on main", () => {
		const users = all.filter((f) => code(read(f)).includes("factory-fire.yml"));
		expect(users).toEqual(["sweep.yml"]);
		expect(job(sweep, "fire")).toMatch(/^ {4}uses: \.\/\.github\/workflows\/factory-fire\.yml$/m);
		expect(code(read("factory-fire.yml"))).toMatch(/^ {4}environment: factory-routine$/m);
	});

	it("gives review-handoff.yml no permission, environment, checkout or called workflow", () => {
		expect(relay).toMatch(/^permissions: \{\}$/m);
		expect(relay).toMatch(/^ {4}permissions: \{\}$/m);
		expect(relay).not.toMatch(
			/environment:|uses:|secrets\.|github\.token|GITHUB_TOKEN|curl|gh api/,
		);
		expect(runBlock(relay, "Hand the review to the sweep on main")).not.toContain("${{");
	});
});

describe("review-handoff.yml, the hand-off onto main", () => {
	const runName = yamlValue(relay, "run-name");
	const handOff = yamlValue(relay, "if", { indent: 4 });

	it.each([
		["sunny-reviewer[bot]", "sunny-reviewer[bot]"],
		["the admin", "sssoto17"],
	])("hands a changes_requested review from %s onto main, carrying the PR number", (_n, login) => {
		const e = reviewEvent("changes_requested", login);
		expect(evaluate(runName, { github: e })).toBe("review-handoff #586");
		expect(evaluate(handOff, { github: e })).toBe(true);
	});

	it.each([
		["an approval", "approved", "sunny-reviewer[bot]"],
		["a comment", "commented", "sunny-reviewer[bot]"],
		["changes requested by another account", "changes_requested", "someone-else"],
		["changes requested by another bot", "changes_requested", "sunny-factory[bot]"],
	])("hands nothing on for %s", (_n, state, login) => {
		const e = reviewEvent(state, login);
		expect(evaluate(runName, { github: e })).toBe("review-handoff: no hand-off for #586");
		expect(evaluate(handOff, { github: e })).toBe(false);
	});

	// The chain end to end: the hand-off's title is what the sweep on main reads, and it carries the
	// PR number, while the relay itself fires nothing (above).
	it("wakes the sweep on main with the PR number, and only for a hand-off", () => {
		const title = evaluate(runName, { github: reviewEvent("changes_requested", "sssoto17", 712) });
		const env = {
			SWEEP_EVENT: "workflow_run",
			SWEEP_RUN_WORKFLOW: "review-handoff",
			SWEEP_RUN_TITLE: title,
		};
		expect(readWake(env)).toEqual({ event: "review", pr: 712, issue: null });
		const run = { name: "review-handoff", conclusion: "success", display_title: title };
		expect(wakes({ event_name: "workflow_run", event: { workflow_run: run } })).toBe(true);
		const none = evaluate(runName, { github: reviewEvent("approved", "sssoto17", 712) });
		const skipped = { ...run, conclusion: "skipped", display_title: none };
		expect(wakes({ event_name: "workflow_run", event: { workflow_run: skipped } })).toBe(false);
	});
});

// sweep.yml's wake condition (D11): the switch job's `if:`, which every later job needs, and the
// concurrency group's choice between `factory-sweep` and a throwaway group.
const switchIf = yamlValue(sweep, "if", { indent: 4, from: sweep.indexOf("\n  switch:\n") });
const group = yamlValue(sweep, "group", { indent: 2, from: sweep.indexOf("\nconcurrency:\n") });
const wakes = (github) => evaluate(switchIf, { github });

describe("sweep.yml's triggers (D11)", () => {
	it("is woken by the five D11 events, and by the chain and the admin's dispatch as before", () => {
		expect(triggers(sweep)).toEqual([
			"schedule",
			"issues",
			"push",
			"workflow_run",
			"workflow_dispatch",
			"repository_dispatch",
		]);
		expect(sweep).toMatch(/^ {2}issues:\n {4}types: \[labeled\]\n/m);
		expect(sweep).toMatch(/^ {2}push:\n {4}branches: \[main\]\n/m);
		expect(sweep).toMatch(
			/^ {2}workflow_run:\n {4}workflows: \[factory, review-handoff\]\n {4}types: \[completed\]\n/m,
		);
		expect(sweep).toMatch(/^ {2}repository_dispatch:\n {4}types: \[factory-done\]\n/m);
		expect(sweep).toMatch(/^ {4}- cron: '23 \* \* \* \*'\n/m);
	});

	const run = (name, conclusion, display_title) => ({
		event_name: "workflow_run",
		event: { workflow_run: { name, conclusion, display_title } },
	});
	it.each([
		[
			"an issue labelled factory:ready",
			{ event_name: "issues", event: { label: { name: "factory:ready" } } },
		],
		["a push to main", { event_name: "push", event: {} }],
		[
			"the routine's factory-done",
			{ event_name: "repository_dispatch", event: { action: "factory-done" } },
		],
		["the hourly schedule", { event_name: "schedule", event: {} }],
		["a review hand-off", run("review-handoff", "success", "review-handoff #586")],
		["a factory run finishing", run("factory", "success", "factory #605")],
		[
			"a cancelled factory run, which the skipped job reports as before",
			run("factory", "cancelled", "factory #605"),
		],
		["the admin's dispatch", { event_name: "workflow_dispatch", event: {} }],
	])("runs a sweep, in the group factory-sweep, on %s", (_n, github) => {
		expect(wakes(github)).toBe(true);
		expect(evaluate(group, { github: { ...github, run_id: 9 } })).toBe("factory-sweep");
	});

	it.each([
		["another label", { event_name: "issues", event: { label: { name: "factory:working" } } }],
		[
			"a review that isn't a hand-off",
			run("review-handoff", "skipped", "review-handoff: no hand-off for #586"),
		],
		["a hand-off run that didn't succeed", run("review-handoff", "failure", "review-handoff #586")],
	])("skips every job on %s, in a throwaway group", (_n, github) => {
		expect(wakes(github)).toBe(false);
		expect(evaluate(group, { github: { ...github, run_id: 9 } })).toBe("factory-sweep-idle-9");
	});

	it("chooses the group by the switch job's very condition", () => {
		expect(group).toBe(
			`\${{ (${switchIf}) && 'factory-sweep' || format('factory-sweep-idle-{0}', github.run_id) }}`,
		);
	});

	it("hands the decide step what woke it, every value through env:", () => {
		const decide = job(sweep, "select");
		for (const [k, v] of [
			["SWEEP_EVENT", "github.event_name"],
			["SWEEP_ACTION", "github.event.action"],
			["SWEEP_LABEL", "github.event.label.name"],
			["SWEEP_ISSUE", "github.event.issue.number"],
			["SWEEP_RUN_WORKFLOW", "github.event.workflow_run.name"],
			["SWEEP_RUN_TITLE", "github.event.workflow_run.display_title"],
		]) {
			expect(decide).toContain(`${k}: \${{ ${v} }}`);
		}
		expect(sweep).not.toContain("client_payload");
	});

	it("passes select's mode to the fire, and refuses a conflict in the factory.yml dispatch", () => {
		expect(job(sweep, "select")).toContain("mode: ${{ steps.decide.outputs.mode }}");
		const dispatch = job(sweep, "dispatch");
		expect(dispatch).toContain("MODE: ${{ needs.select.outputs.mode }}");
		expect(dispatch).toContain(
			'[[ $MODE != conflict ]] || { echo "::error::factory.yml has no conflict mode"; exit 1; }',
		);
	});
});
