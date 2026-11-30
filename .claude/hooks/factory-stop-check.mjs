#!/usr/bin/env node
// Stop hook (#705, check 7): a factory run can't end its turn on a false `FACTORY ready`. Three runs
// stopped on that class (#646, #659, and #605's run 45928803367 on 27 Nov): the Fallow gate denied
// the chained `git switch -c 605-…; git commit`, the branch was never made, the commits landed on
// main, the turn still ended `FACTORY ready: 605-chicken-pen-feed-eggs`, and only a later step on
// the runner found the branch missing. This checks the claim where the agent can still act on it.
// When the last line of the final message that starts with `FACTORY ` (the line factory.yml logs as
// `RESULT factory=`) starts with `FACTORY ready`, the turn is refused, with the reason, unless the
// named branch exists, has commits beyond origin/main and the tree is clean, and, in the routine
// only (FACTORY_RUN=1; #708, admin 29 Nov 2026), every step the route requires for the branch's
// diff is recorded at its tip (factory-route.mjs). A conflict run's `FACTORY merged: <n>-<slug>`
// (#771; D12) is refused unless the branch exists, holds origin/main, the tree is clean and
// origin (asked with ls-remote) has the local head; no route steps. In the routine
// (FACTORY_RUN=1) it also refuses a final message with no line starting `FACTORY ` (#707, admin,
// 28 Nov 2026: no later step reads the routine's run, so it would sit in `factory:working` until
// the 3-hour cap), except a `probe <N>` run, whose last line is `PROBE ok <N>`. Neither routine-only rule acts under today's factory.yml:
// its prompt records no steps, and it reads a missing line in a later step. Claude Code then carries
// the turn on with the reason (https://code.claude.com/docs/en/hooks, "Stop decision control"). The
// loop has a bound of its own: at most MAX_REFUSALS refusals per session, both kinds counted
// together in a file under the temp folder; the next refusal ends the turn with a warning, and the
// hand-off or the sweep's reconcile catches it as before. Claude Code's own cap doesn't suffice
// alone: "after stop hooks have continued the turn eight times in a row, Claude Code overrides the
// next block and ends the turn. The count of consecutive continuations resets each time Claude
// calls a tool" (same page, "Stop input"), so a run that calls a tool between blocks never reaches
// it.
// It acts only in a factory run: today's factory.yml (GITHUB_ACTIONS=true and GITHUB_WORKFLOW=factory,
// which the scrubbed environment keeps: only credentials are scrubbed), or the routine's environment,
// which sets FACTORY_RUN=1 (#705, the admin's setup checklist). Every other session, attended or
// lane, local or cloud, gets no output. Input it can't read, or a folder that isn't a git work tree,
// gets no output either, as in the other hooks: the hand-off and publish steps still check the
// branch after the run.
// Git runs with argument lists, never a shell, and the branch name is checked before any git call.
// Tests: .claude/hooks/factory-stop-check.test.sh
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// #708: the route's required steps, recorded at the branch's tip (ADR-0012, D8).
import { skippedSteps } from "../../.github/scripts/factory-route.mjs";

const BASE = "origin/main";
// Refusals per session before the hook lets a false claim end the turn (#716 review).
const MAX_REFUSALS = 3;
// <N>-<slug>: the issue number, then lowercase words joined by hyphens (factory-prompt.md).
const FACTORY_BRANCH = /^[1-9][0-9]*-[a-z0-9]+(-[a-z0-9]+)*$/;
// factory.yml's split: CRLF, LF, CR, NEL and the two Unicode separators, written as escapes.
const LINE_BREAK = /\r\n|[\n\r\u0085\u2028\u2029]/;
// The probe's reply, the routine's one run without a FACTORY line (#707).
const PROBE_OK = /^PROBE ok [1-9][0-9]*$/;
// The claims a final FACTORY line can make, each with its check and the reason it gives.
const CLAIMS = {
	ready: { check: checkClaim, reason: reasonFor },
	merged: { check: checkMerged, reason: mergedReasonFor }, // a conflict run's (#771; D12)
};

main();

function main() {
	if (!isFactoryRun(process.env)) return;

	let input;
	try {
		input = JSON.parse(readFileSync(0, "utf8"));
	} catch {
		return;
	}

	const message =
		typeof input.last_assistant_message === "string"
			? input.last_assistant_message
			: lastAssistantText(input.transcript_path);
	const refusal = refusalFor(message, input);
	if (refusal === null) return;

	const refused = countRefusal(input.session_id);
	if (refused > MAX_REFUSALS) {
		const warning = `factory-stop-check: refused this ${refusal.what} ${String(MAX_REFUSALS)} times; letting the turn end. ${refusal.problems.join("; ")}.`;
		process.stdout.write(JSON.stringify({ systemMessage: warning }));
		return;
	}

	process.stdout.write(JSON.stringify({ decision: "block", reason: refusal.reason }));
}

/**
 * Why the turn may not end, or null when it may: a routine run's final message with no FACTORY
 * line (#707), or a `FACTORY ready` claim that doesn't hold.
 */
function refusalFor(message, input) {
	const claim = lastFactoryLine(message);
	if (claim === null) {
		// Only the routine: today's factory.yml reads a missing line as `RESULT factory=none` in a
		// later step. A message it couldn't read is no evidence either way.
		if (process.env.FACTORY_RUN !== "1" || typeof message !== "string" || endsProbeOk(message))
			return null;

		const problems = ["your last message has no line starting `FACTORY `"];
		return { what: "turn with no FACTORY line", problems, reason: noLineReason() };
	}
	const verb = Object.keys(CLAIMS).find((v) => claim.startsWith(`FACTORY ${v}`));
	if (verb === undefined) return null;

	const cwd = typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : process.cwd();
	if (git(["rev-parse", "--is-inside-work-tree"], cwd) !== "true") return null;

	const problems = CLAIMS[verb].check(claim, cwd);
	if (problems.length === 0) return null;

	return { what: `FACTORY ${verb}`, problems, reason: CLAIMS[verb].reason(problems) };
}

/**
 * The branch a `FACTORY <verb>: <branch>` claim names, or null when it names none a factory run
 * may claim (isBranchName).
 */
function claimedBranch(claim, verb, cwd) {
	const branch = new RegExp(`^FACTORY ${verb}:\\s*(\\S+)\\s*$`).exec(claim)?.[1] ?? null;
	return branch !== null && isBranchName(branch, cwd) ? branch : null;
}

/**
 * What is wrong with a conflict run's `FACTORY merged` claim (#771; ADR-0012, D12), one sentence
 * each; empty when it holds: the branch exists, holds origin/main, the tree is clean, and origin
 * has the local head, read from the remote itself (`git ls-remote`), since a run can set its own
 * `refs/remotes/origin/<branch>`. A conflict run records no route steps, so none are checked.
 */
function checkMerged(claim, cwd) {
	const branch = claimedBranch(claim, "merged", cwd);
	if (branch === null) {
		return [`\`${claim.slice(0, 120)}\` names no branch: the line is \`FACTORY merged: <n>-<slug>\``];
	}

	const problems = [];
	const local = git(["rev-parse", "-q", "--verify", `refs/heads/${branch}^{commit}`], cwd);
	if (local === null) {
		problems.push(`branch ${branch} doesn't exist (${whereHeadIs(cwd)})`);
	} else {
		const remote = git(["ls-remote", "--heads", "origin", `refs/heads/${branch}`], cwd);
		const pushed = remote === null ? null : (remote.split(/\s/)[0] ?? "");
		if (pushed === null) {
			problems.push(`origin can't be read to see whether ${branch} is pushed`);
		} else if (pushed === "") {
			problems.push(`branch ${branch} isn't pushed: origin has no ${branch}`);
		} else if (pushed !== local) {
			problems.push(`origin's ${branch} isn't the local one (${pushed.slice(0, 7)}, local ${local.slice(0, 7)})`);
		}
		if (git(["merge-base", "--is-ancestor", BASE, branch], cwd) === null) {
			problems.push(`${BASE} isn't merged into ${branch}`);
		}
	}
	problems.push(...uncleanTree(cwd));
	return problems;
}

function mergedReasonFor(problems) {
	return [
		"Your last message ends with `FACTORY merged`, but the claim doesn't hold:",
		...problems.map((p) => `- ${p}.`),
		"Fix what it names (merge origin/main in, commit or remove what is left), then run",
		"`scripts/factory/finish.sh conflict <N> <n>-<slug>` once more, which pushes the branch, and end",
		"with the line it prints. If you can't, end with `FACTORY stopped: <reason>` instead.",
	].join("\n");
}

/** The clean-tree problem, as a one-item list; empty when the tree is clean. */
function uncleanTree(cwd) {
	const changed = git(["status", "--porcelain"], cwd);
	const paths = changed === null ? [] : changed.split("\n").filter(Boolean);
	if (paths.length === 0) return [];

	const shown = paths.slice(0, 5).map((p) => p.slice(3));
	return [`the tree is not clean: ${String(paths.length)} paths changed or untracked (${shown.join(", ")})`];
}

/**
 * Adds one to the session's refusal count and returns it. When the count can't be kept (no
 * session id, an unwritable temp folder) it returns 1, so the hook still refuses and Claude Code's
 * own cap is the bound.
 */
function countRefusal(sessionId) {
	if (typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) return 1;

	const dir = join(tmpdir(), "factory-stop-check");
	const file = join(dir, `${sessionId}.count`);
	let count = 0;
	try {
		count = Number(readFileSync(file, "utf8")) || 0;
	} catch {
		// no refusal yet in this session
	}
	try {
		mkdirSync(dir, { recursive: true });
		writeFileSync(file, String(count + 1));
	} catch {
		return 1;
	}
	return count + 1;
}

function isFactoryRun(env) {
	const factoryWorkflow = env.GITHUB_ACTIONS === "true" && env.GITHUB_WORKFLOW === "factory";
	return factoryWorkflow || env.FACTORY_RUN === "1";
}

/** The last line starting `FACTORY `, split as factory.yml splits the message; null when none. */
function lastFactoryLine(message) {
	if (typeof message !== "string") return null;

	const lines = message.split(LINE_BREAK).filter((l) => l.startsWith("FACTORY "));
	return lines.length === 0 ? null : lines[lines.length - 1];
}

/**
 * A `probe <N>` run, the one run with no FACTORY line: its last non-blank line is `PROBE ok <N>`
 * (the routine's prompt, docs/spikes/factory-routine/admin-setup.md, step 3; and `/factory probe`).
 */
function endsProbeOk(message) {
	const lines = message.split(LINE_BREAK).filter((l) => l.trim() !== "");
	return lines.length > 0 && PROBE_OK.test(lines[lines.length - 1].trim());
}

/** What is wrong with a `FACTORY ready` claim, one sentence each; empty when it holds. */
function checkClaim(claim, cwd) {
	const branch = claimedBranch(claim, "ready", cwd);
	if (branch === null) {
		return [`\`${claim.slice(0, 120)}\` names no branch: the line is \`FACTORY ready: <N>-<slug>\``];
	}

	const problems = [];
	if (!commitExists(`refs/heads/${branch}`, cwd)) {
		problems.push(`branch ${branch} doesn't exist (${whereHeadIs(cwd)})`);
	} else if (!commitExists(`refs/remotes/${BASE}`, cwd)) {
		problems.push(`${BASE} is missing, so the commits can't be counted: run \`git fetch origin main\``);
	} else if (countPast(branch, cwd) === 0) {
		problems.push(`branch ${branch} has no commits beyond ${BASE} (${whereHeadIs(cwd)})`);
	} else if (process.env.FACTORY_RUN === "1") {
		// #708: the routine only; factory.yml's prompt records no steps (admin, 29 Nov 2026).
		problems.push(...skippedSteps(branch, cwd, BASE));
	}

	problems.push(...uncleanTree(cwd));
	return problems;
}

function noLineReason() {
	return [
		"Your last message has no line starting `FACTORY `, and every factory run ends with one (#707):",
		"in the routine no later step reads the run, so the issue would sit in `factory:working` until the 3-hour cap.",
		"End with `FACTORY stopped: <reason>`, short and specific, or `FACTORY ready: <N>-<slug>` once the branch",
		"holds your commits past origin/main and the tree is clean. Never end a turn waiting for anything.",
	].join("\n");
}

function reasonFor(problems) {
	return [
		"Your last message ends with `FACTORY ready`, but the claim doesn't hold:",
		...problems.map((p) => `- ${p}.`),
		"Uncommitted work and a branch that doesn't exist are lost when the run ends (#605, run 45928803367).",
		"Fix it: create the branch where your commits are (`git branch <N>-<slug>` when they landed on HEAD),",
		"commit or remove what is left, check `git log origin/main..<N>-<slug>`, then end with the FACTORY line again.",
		"A command a hook denied didn't run, any part of it: rerun its steps as separate commands.",
		"If you can't, end with `FACTORY stopped: <reason>` instead.",
	].join("\n");
}

/**
 * A factory branch: `<N>-<slug>` as factory-prompt.md names it (factory.yml's hand-off refuses any
 * other, so `main` holding the commits is refused here, while the agent can still fix it), and a
 * name git accepts.
 */
function isBranchName(name, cwd) {
	if (!FACTORY_BRANCH.test(name)) return false;

	return git(["check-ref-format", "--branch", name], cwd) !== null;
}

function commitExists(ref, cwd) {
	return git(["rev-parse", "-q", "--verify", `${ref}^{commit}`], cwd) !== null;
}

function countPast(rev, cwd) {
	return Number(git(["rev-list", "--count", `${BASE}..${rev}`], cwd) ?? "0");
}

/** Where HEAD is and how far past origin/main, so the reason says where the commits went. */
function whereHeadIs(cwd) {
	const head = git(["symbolic-ref", "-q", "--short", "HEAD"], cwd) ?? "detached";
	if (!commitExists(`refs/remotes/${BASE}`, cwd)) return `HEAD is ${head}`;

	return `HEAD is ${head}, ${String(countPast("HEAD", cwd))} commits past ${BASE}`;
}

/** stdout of a git command without its trailing newline (status lines start with a space); null when it fails. */
function git(args, cwd) {
	try {
		return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trimEnd();
	} catch {
		return null;
	}
}

/** The text of the last assistant entry in a transcript (JSONL); null when there is none. */
function lastAssistantText(path) {
	if (typeof path !== "string" || path === "") return null;

	let lines;
	try {
		lines = readFileSync(path, "utf8").split("\n");
	} catch {
		return null;
	}
	for (const line of lines.reverse()) {
		const text = assistantText(line);
		if (text !== null) return text;
	}
	return null;
}

function assistantText(line) {
	let entry;
	try {
		entry = JSON.parse(line);
	} catch {
		return null;
	}
	const content = entry?.type === "assistant" ? entry.message?.content : null;
	if (!Array.isArray(content)) return null;

	const texts = content.filter((c) => c?.type === "text" && typeof c.text === "string").map((c) => c.text);
	return texts.length === 0 ? null : texts.join("\n");
}
