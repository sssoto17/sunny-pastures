import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../../actions/supabase-stack/start.sh", import.meta.url));
const CONFIG = fileURLToPath(new URL("../../../supabase/config.toml", import.meta.url));

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

// Every command the script calls is a fake that logs its call. `failures` is how many times
// `pnpm db:start` fails first; both CLIs print a line that must stay out of the log.
function run({ failures = 0, reserved = "", sysctlFails = false } = {}) {
	dir = mkdtempSync(join(tmpdir(), "stack-start-"));
	mkdirSync(join(dir, "bin"));
	const fakes = {
		pnpm: `echo "URL-ON-STDOUT"\n(($(grep -c '^pnpm' "${dir}/log") > ${failures})) || { echo "redacted error" >&2; exit 1; }`,
		supabase: `echo "KEY-ON-STDOUT"; echo "KEY-ON-STDERR" >&2; exit 1`,
		sysctl: `[[ $1 == -n ]] && echo "${reserved}"\nexit 0`,
		sudo: `exit ${sysctlFails ? 1 : 0}`,
		sleep: "",
	};
	for (const [name, body] of Object.entries(fakes)) {
		const path = join(dir, "bin", name);
		writeFileSync(path, `#!/usr/bin/env bash\necho "${name} $*" >>"${dir}/log"\n${body}\n`);
		chmodSync(path, 0o755);
	}
	const res = spawnSync("bash", [SCRIPT], {
		encoding: "utf8",
		env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, EXCLUDE: "studio,vector" },
	});
	const log = readFileSync(join(dir, "log"), "utf8").trim().split("\n");
	return { code: res.status, out: res.stdout + res.stderr, log };
}

const START = "pnpm db:start --exclude studio,vector";
const reserve = (ports) => `sudo sysctl -q -w net.ipv4.ip_local_reserved_ports=${ports}`;

describe("supabase-stack's start.sh", () => {
	it("reserves the ports, then starts the stack once, showing none of its stdout", () => {
		const r = run();
		expect(r.code).toBe(0);
		expect(r.log.slice(1)).toEqual([reserve("55320-55329"), START]);
		expect(r.out).toBe("The Supabase stack is up (excluded: studio,vector).\n");
	});

	it("keeps the ports the runner already reserves", () => {
		expect(run({ reserved: "8080,9000-9010" }).log).toContain(
			reserve("8080,9000-9010,55320-55329"),
		);
	});

	it("starts without the reservation when the runner refuses it, and says so", () => {
		const r = run({ sysctlFails: true });
		expect(r.code).toBe(0);
		expect(r.out).toContain("::warning title=supabase-stack::Couldn't reserve");
	});

	it("clears a failed start and tries once more, showing nothing the raw CLI prints", () => {
		const r = run({ failures: 1 });
		expect(r.code).toBe(0);
		expect(r.log.slice(2)).toEqual([START, "supabase stop --no-backup", "sleep 10", START]);
		expect(r.out).toContain("redacted error");
		expect(r.out).toContain("::warning title=supabase-stack::");
		expect(r.out).not.toMatch(/ON-STD(OUT|ERR)/);
	});

	it("fails when the second start fails too, and never tries a third", () => {
		const r = run({ failures: 9 });
		expect(r.code).not.toBe(0);
		expect(r.log.filter((l) => l === START)).toHaveLength(2);
		expect(r.out).not.toContain("is up");
	});

	it("reserves a range that covers every 553xx port in supabase/config.toml", () => {
		const ports = [...readFileSync(CONFIG, "utf8").matchAll(/^\w*port = (55\d{3})$/gm)].map((m) =>
			Number(m[1]),
		);
		expect(ports.length).toBeGreaterThan(3);
		for (const port of ports) {
			expect(port).toBeGreaterThanOrEqual(55320);
			expect(port).toBeLessThanOrEqual(55329);
		}
	});
});
