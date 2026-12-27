#!/usr/bin/env node
// factory-stop-reason.mjs: why a factory run ended without a PR, as the Markdown factory-label.sh
// puts in the issue's `factory:failed` comment (#1383). The run already wrote it on the issue, but in an
// edited comment, which notifies nobody (ADR-0012, section 5). Two comments hold it:
// - `**Factory plan**` (scripts/factory/plan-comment.sh): the stop line of its `Report` block. The
//   run writes the block by hand, so its spellings are read: `Stop reason:` or `Stop:`, bold or not;
// - `**Factory: needs decision**` (scripts/factory/triage-stop.sh): the question, when triage
//   stopped the run before it made a plan.
// Only this run's count: by the owner, a member or a collaborator (the repo is public; the routine
// acts as the admin), and written or edited since the run's claim, so a run that died without a
// word never shows an earlier run's reason. The newest edited wins.
// The reason is quoted as text in a fence, on one line and cut at 500 characters, as finish.sh
// quotes a PR run's stop (#820), so no mention or link in it renders. It isn't masked again: it is
// already public, on the same issue.
//
// Stdin: the issue's comments, a JSON array of `{body, author_association, updated_at, html_url}`.
// Env: SINCE, when the run was claimed (ISO 8601).
// Exit codes: 0 the Markdown is on stdout, a run that left no reason included; 1 the input can't be
// read.
// Tests: .github/scripts/tests/factory-stop-reason.test.mjs
import { readFileSync } from "node:fs";

import { isMain } from "./diff.mjs";

const PLAN = "**Factory plan**";
const DECISION = "**Factory: needs decision**";
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const MAX = 500;

const REPORT = /^(?:#{1,6}\s+|\*\*)Report\b/i;
const STOP = /^(\s*)(?:[-*+]\s+)?(?:\*\*)?Stop(?:ped)?(?: reason)?(?:\*\*)?:(?:\*\*)?(.*)$/i;
const LIST_ITEM = /^(\s*)[-*+]\s/;

/** The Markdown that says why the run claimed at `since` stopped, or that it left no reason. */
export function describeStop(comments, since) {
	const claimed = Date.parse(since);
	if (Number.isNaN(claimed)) throw new Error("SINCE isn't a time");
	const mine = comments.filter(
		(c) =>
			TRUSTED.includes(c.author_association) &&
			(c.body.startsWith(PLAN) || c.body.startsWith(DECISION)) &&
			Date.parse(c.updated_at) >= claimed,
	);
	mine.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
	const [newest] = mine;
	if (!newest) {
		return "The run left no reason on this issue: only its routine session shows why it ended.";
	}
	const isPlan = newest.body.startsWith(PLAN);
	const link = `[${isPlan ? "plan comment" : "question"}](${newest.html_url})`;
	const reason = isPlan ? reportedStop(newest.body) : decision(newest.body);
	if (!reason) return `The run recorded no stop reason in its ${link}.`;
	return `Stop reason, from the run's ${link}:\n\n${quote(reason)}`;
}

/** The stop reason in the last `Report` block of a plan comment, on one line; null for none. */
export function reportedStop(body) {
	const lines = body.replaceAll("\r", "").split("\n");
	const report = lines.slice(lines.findLastIndex((l) => REPORT.test(l)));
	if (!REPORT.test(report[0])) return null;
	const at = report.findIndex((l) => STOP.test(l));
	if (at === -1) return null;
	const [, indent, first] = STOP.exec(report[at]);
	const rest = report.slice(at + 1);
	const end = rest.findIndex((l) => endsItem(l, indent.length));
	const reason = oneLine([first, ...(end === -1 ? rest : rest.slice(0, end))].join(" "));
	return reason === "" || /^none\b/i.test(reason) ? null : reason;
}

// A blank line, or the next item of the same list or an outer one, ends an item; its own nested
// items don't.
function endsItem(line, indent) {
	const item = LIST_ITEM.exec(line);
	return line.trim() === "" || (item !== null && item[1].length <= indent);
}

// The question triage-stop.sh posted: what stands between its heading and its closing paragraph.
function decision(body) {
	const [question] = body
		.replaceAll("\r", "")
		.slice(DECISION.length)
		.split("\n\nThe factory stopped");
	return `needs decision: ${oneLine(question)}`;
}

function oneLine(text) {
	return text.replace(/\s+/g, " ").trim();
}

// In a fence longer than any backtick run in it.
function quote(reason) {
	const chars = [...reason];
	const text = chars.length > MAX ? `${chars.slice(0, MAX).join("")}…` : reason;
	const runs = (text.match(/`+/g) ?? []).map((r) => r.length);
	const fence = "`".repeat(Math.max(3, ...runs.map((n) => n + 1)));
	return `${fence}text\n${text}\n${fence}`;
}

if (isMain(import.meta.url)) {
	try {
		console.log(describeStop(JSON.parse(readFileSync(0, "utf8")), process.env.SINCE));
	} catch (e) {
		console.error(`factory-stop-reason: ${e.message}`);
		process.exitCode = 1;
	}
}
