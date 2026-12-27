import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const LABEL = fileURLToPath(new URL("../factory-label.sh", import.meta.url));

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

// A fake gh on PATH that logs each call (method, path and token) and answers as gh would after its
// --jq: the issue carries the factory:* states in HAVE ("ready", "ready failed", or "" for none),
// in that order, beside another label, and its --jq runs on them. A comment's body file is copied
// to `comment`. The issue's comments are COMMENTS, JSON; unset, that read fails.
function run(script, env) {
	dir = mkdtempSync(join(tmpdir(), "factory-label-"));
	mkdirSync(join(dir, "bin"));
	writeFileSync(
		join(dir, "bin", "gh"),
		`#!/usr/bin/env bash
m=GET; path=""; q=""; prev=""
for a; do case $a in -X) ;; GET|POST|DELETE|PATCH) m=$a ;; repos/*) path=$a ;; body=@*) cp "\${a#body=@}" "${dir}/comment" ;; esac; [[ $prev == --jq ]] && q=$a; prev=$a; done
echo "$m $path token=$GH_TOKEN" >>"${dir}/calls"
case "$m $path" in
  "GET repos/o/r/issues/42")
    jq -r "$q" <<<"$(jq -n --arg h "$HAVE" '{labels: ([$h | splits(" ") | select(. != "") | {name: "factory:\\(.)"}] + [{name: "area:tools"}])}')" ;;
  "GET repos/o/r/issues/42/comments?per_page=100")
    [[ -n \${COMMENTS-} ]] || exit 1; jq -c "$q" <<<"$COMMENTS" ;;
esac
`,
	);
	chmodSync(join(dir, "bin", "gh"), 0o755);
	writeFileSync(join(dir, "calls"), "");
	const res = spawnSync("bash", [script], {
		encoding: "utf8",
		env: {
			PATH: `${join(dir, "bin")}:${process.env.PATH}`,
			GITHUB_REPOSITORY: "o/r",
			GH_TOKEN: "app-token",
			ISSUE: "42",
			HAVE: "",
			...env,
		},
	});
	const read = (f) => {
		try {
			return readFileSync(join(dir, f), "utf8");
		} catch {
			return null;
		}
	};
	return {
		code: res.status,
		log: res.stdout + res.stderr,
		calls: read("calls").trim().split("\n").filter(Boolean),
		comment: read("comment"),
	};
}

const label = (env) => run(LABEL, env);

describe("factory-label.sh", () => {
	it("moves factory:ready to factory:working: removes the old label before adding the new", () => {
		const r = label({ HAVE: "ready", TO: "working", WHY: "dispatched" });
		expect(r.code).toBe(0);
		expect(r.calls).toEqual([
			"GET repos/o/r/issues/42 token=app-token",
			"DELETE repos/o/r/issues/42/labels/factory:ready token=app-token",
			"POST repos/o/r/issues/42/labels token=app-token",
		]);
		expect(r.log).toMatch(/^LABEL #42: ready -> working \(dispatched\)$/m);
		expect(r.comment).toBeNull();
	});

	it("leaves at most one factory:* label: every other one goes", () => {
		const r = label({ HAVE: "ready working failed", TO: "failed", WHY: "kept" });
		expect(r.calls.slice(1)).toEqual([
			"DELETE repos/o/r/issues/42/labels/factory:ready token=app-token",
			"DELETE repos/o/r/issues/42/labels/factory:working token=app-token",
		]);
		expect(r.comment).toBeNull(); // it was failed already
	});

	it("moves to factory:failed with one comment: the reason and how to retry", () => {
		const r = label({ HAVE: "working", TO: "failed", WHY: "run vanished" });
		expect(r.calls.at(-1)).toBe("POST repos/o/r/issues/42/comments token=app-token");
		expect(r.comment).toMatch(/^`factory:failed`: run vanished\n\n/);
		expect(r.comment).toContain(
			"To retry, add `factory:ready`: the next sweep removes `factory:failed`.",
		);
	});

	it("quotes the stop reason of the run claimed at SINCE, before how to retry", () => {
		const COMMENTS = JSON.stringify([
			{
				body: "**Factory plan**\n\n## Report\n- **Stop:** over the split size: 575 lines",
				author_association: "OWNER",
				updated_at: "2026-12-05T22:57:12Z",
				html_url: "https://github.com/o/r/issues/42#issuecomment-1",
			},
		]);
		const SINCE = "2026-12-05T22:25:00Z";
		const r = label({ HAVE: "working", TO: "failed", WHY: "the run ended", SINCE, COMMENTS });
		expect(r.code).toBe(0);
		expect(r.comment).toBe(`\`factory:failed\`: the run ended

Stop reason, from the run's [plan comment](https://github.com/o/r/issues/42#issuecomment-1):

\`\`\`text
over the split size: 575 lines
\`\`\`

To retry, add \`factory:ready\`: the next sweep removes \`factory:failed\`.
`);
	});

	it("still moves the label and comments when the reason can't be read", () => {
		const SINCE = "2026-12-05T22:25:00Z";
		const r = label({ HAVE: "working", TO: "failed", WHY: "the run ended", SINCE });
		expect(r.code).toBe(0);
		expect(r.calls).toContain("POST repos/o/r/issues/42/labels token=app-token");
		expect(r.comment).toContain(
			"The run's stop reason couldn't be read from this issue's comments.",
		);
		expect(r.comment).toContain("To retry, add `factory:ready`");
	});

	it("strips every factory:* label for none, and does nothing when there is nothing to do", () => {
		const none = label({ HAVE: "review", TO: "none", WHY: "the issue is closed" });
		expect(none.calls.slice(1)).toEqual([
			"DELETE repos/o/r/issues/42/labels/factory:review token=app-token",
		]);
		expect(none.log).toMatch(/^LABEL #42: review -> none \(the issue is closed\)$/m);
		for (const [HAVE, TO] of [
			["working", "working"],
			["", "none"],
		]) {
			const same = label({ HAVE, TO, WHY: "x" });
			expect(same.code).toBe(0);
			expect(same.calls).toHaveLength(1);
			expect(same.log).toMatch(/^LABEL #42: already /m);
		}
	});

	it("moves only from a state in FROM", () => {
		const left = label({ HAVE: "ready", TO: "failed", WHY: "gate", FROM: "working" });
		expect(left.calls).toHaveLength(1);
		expect(left.log).toMatch(/^LABEL #42: left at ready, not one of: working \(gate\)$/m);
		const moved = label({ HAVE: "working", TO: "failed", WHY: "gate", FROM: "working" });
		expect(moved.calls).toContain("POST repos/o/r/issues/42/labels token=app-token");
	});

	it.each([
		["an issue that isn't a number", { ISSUE: "42/../1", TO: "working" }],
		["a state that isn't one of the four or none", { TO: "merged" }],
		["a state that only contains one", { TO: "ready working" }],
	])("refuses %s before any call", (_n, env) => {
		const r = label(env);
		expect(r.code).toBe(1);
		expect(r.calls).toEqual([]);
	});

	// #781: the set and its order are factory-rules.mjs FACTORY_LABELS', whatever order the issue
	// lists its labels in.
	it("reads the issue's factory:* labels in the module's order", () => {
		const r = label({ HAVE: "failed review", TO: "none", WHY: "closed" });
		expect(r.log).toMatch(/^LABEL #42: review failed -> none \(closed\)$/m);
		expect(r.calls.slice(1)).toEqual([
			"DELETE repos/o/r/issues/42/labels/factory:review token=app-token",
			"DELETE repos/o/r/issues/42/labels/factory:failed token=app-token",
		]);
	});

	it("keeps WHY on one log line", () => {
		const r = label({ HAVE: "ready", TO: "working", WHY: "a\n::error::forged" });
		expect(r.log).toMatch(/^LABEL #42: ready -> working \(a ::error::forged\)$/m);
		expect(r.log).not.toMatch(/^::error::forged/m);
	});
});
