import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { commentFor } from "../unticked-boxes.mjs";
import { evaluate, yamlValue } from "./gh-expr.mjs";
import { GH_ESCAPE_REFUSAL, runBlock, stripComments } from "./workflow-step.mjs";

// The auto-merge backstop (#746; ADR-0002, area 2, "Auto-merge"): its `if:` run on event fixtures
// shaped like GitHub's `pull_request: closed` payload, and its run block run with a fake gh.
const yml = stripComments(
	readFileSync(new URL("../../workflows/merge-closes.yml", import.meta.url), "utf8"),
);
const issueClosed = readFileSync(
	new URL("../../workflows/issue-closed.yml", import.meta.url),
	"utf8",
);
const STEP = "Close the issues GitHub left open";
const UNTICKED_STEP = "Comment the closed issues' unticked boxes";
const jobIf = yamlValue(yml, "if", { indent: 4 });
// One job's lines: from its key to the next job's key or the end.
const job = (name) => {
	const at = yml.indexOf(`\n  ${name}:\n`);
	if (at < 0) throw new Error(`no job ${name}`);
	const next = yml.slice(at + 1).search(/\n {2}\S/);
	return next < 0 ? yml.slice(at) : yml.slice(at, at + 1 + next);
};

// A `pull_request: closed` event as GitHub sends it, trimmed.
const closed = ({ merged = true, base = "main", head = "o/r" } = {}) => ({
	repository: "o/r",
	event_name: "pull_request",
	event: {
		action: "closed",
		repository: { default_branch: "main" },
		pull_request: {
			number: 741,
			merged,
			base: { ref: base },
			head: { repo: { full_name: head } },
			body: "Part of #12\n\nCloses #740",
		},
	},
});

describe("merge-closes.yml's trigger and permissions", () => {
	it("runs on a closed pull_request into main, never pull_request_target", () => {
		expect(yml).toMatch(
			/^on:\n {2}pull_request:\n {4}types: \[closed\]\n {4}branches: \[main\]\n/m,
		);
		expect(yml).not.toContain("pull_request_target");
	});

	it.each([
		["close", ["issues: write", "pull-requests: read"]],
		["unticked", ["contents: read", "issues: write"]],
	])("gives the %s job only %j", (name, want) => {
		expect(yml).toMatch(/^permissions: \{\}$/m);
		const perms = job(name).match(/^ {4}permissions:\n((?: {6}\S.*\n)+)/m)[1];
		expect(
			perms
				.trim()
				.split("\n")
				.map((l) => l.replace(/ #.*/, "").trim()),
		).toEqual(want);
	});

	it("reads no secret and puts no expression in either job's shell", () => {
		expect(yml).not.toMatch(/secrets\./);
		expect(runBlock(yml, STEP)).not.toContain("${{");
		expect(runBlock(yml, UNTICKED_STEP)).not.toContain("${{");
	});

	it("checks out nothing in the job that can read the PR", () => {
		expect(job("close")).not.toMatch(/uses:|actions\/checkout/);
	});

	it("checks out only the scripts, without credentials, with issue-closed.yml's pinned checkout", () => {
		const uses = job("unticked").match(/uses: (\S+)/g);
		expect(uses).toHaveLength(1);
		expect(issueClosed).toContain(uses[0]);
		expect(job("unticked")).toMatch(
			/with:\n {10}persist-credentials: false\n {10}sparse-checkout: \.github\/scripts\n/,
		);
	});

	it("never reads the PR's body, title or branch", () => {
		expect(yml).not.toMatch(/pull_request\.(body|title)|head\.ref|head_ref|GITHUB_HEAD_REF/);
	});
});

describe("merge-closes.yml's job condition", () => {
	it("runs for a PR from this repo merged into the default branch", () => {
		expect(evaluate(jobIf, { github: closed() })).toBe(true);
	});

	it.each([
		["a PR closed unmerged", closed({ merged: false })],
		["a stack part merged into another part's branch", closed({ base: "746-part-1" })],
		["a fork's PR", closed({ head: "someone/r" })],
	])("skips %s", (_n, github) => {
		expect(evaluate(jobIf, { github })).toBe(false);
	});
});

// A fake gh: logs each call on one line. The GraphQL read answers from closing.json through the
// script's own --jq filter, run with the real jq, so the filter is tested too. Every write
// answers nothing, as `--silent` does.
const FAKE_GH = `#!/usr/bin/env bash
d=$(dirname "$0")
s="$*"
s=$(tr -s ' \\n' ' ' <<<"$s")
s=\${s% }
printf '%s\\n' "$s" >>"$d/calls"
jqf=""; prev=""
for a in "$@"; do
  [[ $prev == --jq ]] && jqf=$a
  prev=$a
done
case "$*" in
  "api graphql "*) [[ -f $d/fail-read ]] && exit 1 ;;
  "api --silent -X PATCH repos/o/r/issues/"*) [[ -f $d/fail-close ]] && exit 1; exit 0 ;;
  "api --silent -X POST repos/o/r/issues/"*"/comments "*) [[ -f $d/fail-comment ]] && exit 1; exit 0 ;;
  *) echo "fake gh: unexpected call: $*" >&2; exit 98 ;;
esac
out="$d/response"
jq -r "$jqf" "$d/closing.json" >"$out"
${GH_ESCAPE_REFUSAL}`;

// A node of closingIssuesReferences as GraphQL gives it.
const ref = (number, state = "OPEN", repo = "o/r") => ({
	number,
	state,
	repository: { nameWithOwner: repo },
});

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

function backstop(refs, { pr = "741", fail = [] } = {}) {
	dir = mkdtempSync(join(tmpdir(), "merge-closes-"));
	writeFileSync(join(dir, "gh"), FAKE_GH);
	chmodSync(join(dir, "gh"), 0o755);
	writeFileSync(join(dir, "calls"), "");
	writeFileSync(
		join(dir, "closing.json"),
		JSON.stringify({
			data: { repository: { pullRequest: { closingIssuesReferences: { nodes: refs } } } },
		}),
	);
	for (const f of fail) writeFileSync(join(dir, `fail-${f}`), "");
	const r = spawnSync("bash", ["-c", runBlock(yml, STEP)], {
		encoding: "utf8",
		env: {
			PATH: `${dir}:${process.env.PATH}`,
			GH_TOKEN: "x",
			GITHUB_REPOSITORY: "o/r",
			PR: pr,
			SETTLE: "0",
			GITHUB_OUTPUT: join(dir, "out"),
		},
	});
	const calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n").filter(Boolean);
	const output = existsSync(join(dir, "out")) ? readFileSync(join(dir, "out"), "utf8") : "";
	return { ...r, calls, output, writes: calls.filter((c) => !c.startsWith("api graphql ")) };
}

describe("merge-closes.yml's backstop step", () => {
	it("reads the PR's closing references from GraphQL, by number", () => {
		const { status, calls } = backstop([]);
		expect(status).toBe(0);
		expect(calls).toHaveLength(1);
		expect(calls[0]).toMatch(/^api graphql -f query=.*closingIssuesReferences/);
		expect(calls[0]).toContain("-F owner=o -F name=r -F pr=741");
	});

	it("closes an open linked issue as completed, then comments the PR's number", () => {
		const { status, writes, stdout } = backstop([ref(740)]);
		expect(status).toBe(0);
		expect(writes).toEqual([
			"api --silent -X PATCH repos/o/r/issues/740 -f state=closed -f state_reason=completed",
			"api --silent -X POST repos/o/r/issues/740/comments -f body=Closed by the merge of #741: GitHub left it open (auto-merge backstop, #746).",
		]);
		expect(stdout).toContain("closed #740");
	});

	it("leaves an issue GitHub already closed alone", () => {
		const { status, writes, stdout } = backstop([ref(740, "CLOSED")]);
		expect(status).toBe(0);
		expect(writes).toEqual([]);
		expect(stdout).toContain("nothing left open");
	});

	// The script reads nothing but the references (the fake refuses any other read, and the static
	// test above finds no body, title or branch), so a `Part of #N` mention, which GitHub resolves
	// to no reference, can only reach it as an empty list.
	it("does nothing when GitHub resolved no closing reference, as for a `Part of #N` mention", () => {
		const { status, calls, writes } = backstop([]);
		expect(status).toBe(0);
		expect(calls.join("\n")).not.toMatch(/pulls\/|body|title/);
		expect(writes).toEqual([]);
	});

	it("waits for GitHub's own close to land before it reads", () => {
		expect(yml).toMatch(/^ {10}SETTLE: [1-9]\d*$/m);
		expect(runBlock(yml, STEP)).toMatch(/sleep "\$SETTLE"\n[\s\S]*gh api graphql/);
	});

	it("never touches an issue in another repository", () => {
		const { status, writes } = backstop([ref(5, "OPEN", "o/other"), ref(740)]);
		expect(status).toBe(0);
		expect(writes.join("\n")).not.toContain("issues/5");
		expect(writes[0]).toContain("issues/740 ");
	});

	it("closes every open one of several, and skips the closed ones", () => {
		const { writes } = backstop([ref(740), ref(741, "CLOSED"), ref(742)]);
		expect(writes.filter((w) => w.includes("PATCH"))).toEqual([
			"api --silent -X PATCH repos/o/r/issues/740 -f state=closed -f state_reason=completed",
			"api --silent -X PATCH repos/o/r/issues/742 -f state=closed -f state_reason=completed",
		]);
	});

	it("refuses a PR number that isn't one, before any call", () => {
		const { status, calls } = backstop([ref(740)], { pr: "1; rm -rf /" });
		expect(status).not.toBe(0);
		expect(calls).toEqual([]);
	});

	it("fails when it can't read the references, closing nothing", () => {
		const { status, writes } = backstop([ref(740)], { fail: ["read"] });
		expect(status).not.toBe(0);
		expect(writes).toEqual([]);
	});

	it("fails, naming it, when the comment after a close fails", () => {
		const { status, writes, stdout } = backstop([ref(740)], { fail: ["comment"] });
		expect(status).not.toBe(0);
		expect(writes[0]).toContain("PATCH");
		expect(stdout).toContain("::error::merge-closes: these failed: #740's comment");
	});

	it("fails, without the comment, when a close fails", () => {
		const { status, writes, stdout } = backstop([ref(740)], { fail: ["close"] });
		expect(status).not.toBe(0);
		expect(writes.join("\n")).not.toContain("comments");
		expect(stdout).toContain("::error::");
	});
});

// #750: GitHub starts no workflow for an event the job's GITHUB_TOKEN causes, so a backstop close
// never fires issue-closed.yml. The close job hands the numbers it closed to the unticked job, which
// runs issue-closed.yml's script on each.
describe("merge-closes.yml's hand-off to the unticked job", () => {
	it("outputs the numbers it closed, leaving out a failed close", () => {
		expect(backstop([ref(740), ref(742)]).output).toBe("closed=740 742\n");
		expect(backstop([ref(740)], { fail: ["close"] }).output).toBe("closed=\n");
	});

	it("still hands on an issue it closed when its own comment fails", () => {
		expect(backstop([ref(740)], { fail: ["comment"] }).output).toBe("closed=740\n");
	});

	it("starts the unticked job after the close job, even when the close job failed", () => {
		expect(job("unticked")).toMatch(/^ {4}needs: close$/m);
		const jobOutput = yamlValue(yml, "closed", { indent: 6 });
		expect(jobOutput).toBe("${{ steps.close.outputs.closed }}");
		const cond = yamlValue(yml, "if", { indent: 4, from: yml.indexOf("\n  unticked:\n") });
		// `!cancelled()` runs it whatever the close job's result; gh-expr has no status functions,
		// so the rest of the condition is evaluated on its own.
		const [status, rest] = cond.split(" && ");
		expect(status).toBe("${{ !cancelled()");
		const run = (closed) =>
			evaluate(rest.replace(/\s*\}\}$/, ""), { needs: { close: { outputs: { closed } } } });
		expect(run("740")).toBe(true);
		expect(run("")).toBe(false);
	});
});

// A fake gh for the unticked job: the issue read answers from fixture-<n>.json through the step's own
// --jq filter, and the comment is copied to posted-<n>.md.
const FAKE_GH_UNTICKED = `#!/usr/bin/env bash
d=$(dirname "$0")
printf '%s\\n' "$*" >>"$d/calls"
jqf=""; prev=""; body=""
for a in "$@"; do
  [[ $prev == --jq ]] && jqf=$a
  [[ $a == body=@* ]] && body=\${a#body=@}
  prev=$a
done
s="$*"
n=\${s#*repos/o/r/issues/}
case "$s" in
  *"repos/o/r/issues/"*"/comments "*)
    n=\${n%%/*}
    [[ -f $d/fail-comment ]] && exit 1
    cp "$body" "$d/posted-$n.md"; exit 0 ;;
  *"repos/o/r/issues/"*)
    n=\${n%% *}
    [[ -f $d/fail-read ]] && exit 1
    out="$d/response"
    jq "$jqf" "$d/fixture-$n.json" >"$out" || exit 1 ;;
  *) echo "fake gh: unexpected call: $*" >&2; exit 98 ;;
esac
${GH_ESCAPE_REFUSAL}`;

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

function unticked(issues, { closed = Object.keys(issues).join(" "), fail = [] } = {}) {
	dir = mkdtempSync(join(tmpdir(), "merge-closes-unticked-"));
	writeFileSync(join(dir, "gh"), FAKE_GH_UNTICKED);
	chmodSync(join(dir, "gh"), 0o755);
	writeFileSync(join(dir, "calls"), "");
	for (const [n, body] of Object.entries(issues)) {
		writeFileSync(join(dir, `fixture-${n}.json`), JSON.stringify({ number: Number(n), body }));
	}
	for (const f of fail) writeFileSync(join(dir, `fail-${f}`), "");
	const r = spawnSync("bash", ["-c", runBlock(yml, UNTICKED_STEP)], {
		cwd: ROOT,
		encoding: "utf8",
		env: {
			PATH: `${dir}:${process.env.PATH}`,
			GH_TOKEN: "x",
			GITHUB_REPOSITORY: "o/r",
			RUNNER_TEMP: dir,
			CLOSED: closed,
		},
	});
	const posted = (n) =>
		existsSync(join(dir, `posted-${n}.md`))
			? readFileSync(join(dir, `posted-${n}.md`), "utf8")
			: null;
	const calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n").filter(Boolean);
	return { ...r, calls, posted };
}

describe("merge-closes.yml's unticked job", () => {
	it("posts issue-closed.yml's comment on a closed issue with unticked boxes", () => {
		const { status, posted } = unticked({ 740: "## Criteria\n\n- [x] done\n- [ ] not done" });
		expect(status).toBe(0);
		expect(posted(740)).toBe(commentFor(["not done"]));
	});

	it("posts nothing on an issue with every box ticked, or with no body", () => {
		const { status, posted, calls } = unticked({ 740: "- [x] done", 741: null });
		expect(status).toBe(0);
		expect(posted(740)).toBeNull();
		expect(posted(741)).toBeNull();
		expect(calls.join("\n")).not.toContain("comments");
	});

	it("comments each of several issues on its own", () => {
		const { posted } = unticked({ 740: "- [ ] a", 742: "- [ ] b" });
		expect(posted(740)).toBe(commentFor(["a"]));
		expect(posted(742)).toBe(commentFor(["b"]));
	});

	it("skips a number that isn't one, comments the rest, and fails naming it", () => {
		const { status, posted, calls, stdout } = unticked({ 740: "- [ ] a" }, { closed: "1;rm 740" });
		expect(status).not.toBe(0);
		expect(posted(740)).toBe(commentFor(["a"]));
		expect(calls.join("\n")).not.toContain("1;rm");
		expect(stdout).toContain("::error::merge-closes: these failed: 1;rm");
	});

	it("fails, naming the issue, when its read or its comment fails", () => {
		const read = unticked({ 740: "- [ ] a" }, { fail: ["read"] });
		expect(read.status).not.toBe(0);
		expect(read.stdout).toContain("#740's read");
		const comment = unticked({ 740: "- [ ] a" }, { fail: ["comment"] });
		expect(comment.status).not.toBe(0);
		expect(comment.stdout).toContain("#740's unticked-box comment");
	});
});
