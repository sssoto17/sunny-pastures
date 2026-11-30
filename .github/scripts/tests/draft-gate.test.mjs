import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../draft-gate.sh", import.meta.url));

// A fake gh: logs each call and answers `gh api repos/o/r/pulls/<n> --jq .draft` with OUT on
// stdout, ERR on stderr and CODE as its exit code. Any other call is a failure of its own.
const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$*" >>"$(dirname "$0")/calls"
[ "$*" = "api repos/o/r/pulls/7 --jq .draft" ] || { echo "fake: unexpected gh call: $*" >&2; exit 99; }
printf '%s' "$OUT"; printf '%s' "$ERR" >&2
exit "\${CODE:-0}"
`;

// One folder per run: the fake gh, its call log and GITHUB_OUTPUT, removed after each test.
const runs = [];
afterEach(() => {
	for (const d of runs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function run({ event = "pull_request", out = "", err = "", code = 0 } = {}) {
	const bin = mkdtempSync(join(tmpdir(), "draft-gate-"));
	runs.push(bin);
	writeFileSync(join(bin, "gh"), FAKE_GH, { mode: 0o755 });
	writeFileSync(join(bin, "calls"), "");
	writeFileSync(join(bin, "output"), "");
	const env = { GITHUB_REPOSITORY: "o/r", GITHUB_EVENT_NAME: event, PR: "7", OUT: out, ERR: err };
	const res = spawnSync("bash", [SCRIPT], {
		encoding: "utf8",
		env: {
			...env,
			PATH: `${bin}:${process.env.PATH}`,
			GITHUB_OUTPUT: join(bin, "output"),
			CODE: `${code}`,
		},
	});
	const file = (name) => readFileSync(join(bin, name), "utf8");
	return {
		code: res.status,
		out: res.stdout + res.stderr,
		calls: file("calls"),
		output: file("output"),
	};
}

describe("draft-gate.sh (the gate job's step)", () => {
	it("writes draft=true for a draft PR", () => {
		const r = run({ out: "true\n" });
		expect(r.code).toBe(0);
		expect(r.output).toBe("draft=true\n");
		expect(r.out).toContain("PR #7 draft: true");
	});

	it("writes draft=false for a ready PR", () => {
		const r = run({ out: "false\n" });
		expect(r.code).toBe(0);
		expect(r.output).toBe("draft=false\n");
	});

	it("leaves draft empty and warns when the API answers with an error body", () => {
		const r = run({
			out: '{"message":"Not Found","status":"404"}',
			err: "gh: Not Found (HTTP 404)\n",
			code: 1,
		});
		expect(r.code).toBe(0);
		expect(r.output).toBe("draft=\n");
		expect(r.out).toContain("::warning title=draft gate::couldn't read PR #7; the jobs run");
	});

	// The reset mutant: without `draft=""` on the failure path, the printed `true` survives and
	// every job skips on a read that failed.
	it("leaves draft empty when gh prints true but exits non-zero", () => {
		const r = run({ out: "true\n", code: 1 });
		expect(r.code).toBe(0);
		expect(r.output).toBe("draft=\n");
		expect(r.out).toContain("::warning title=draft gate::");
	});

	it("leaves draft empty on push, without asking GitHub", () => {
		const r = run({ event: "push", out: "true\n" });
		expect(r.code).toBe(0);
		expect(r.output).toBe("draft=\n");
		expect(r.calls).toBe("");
	});
});
