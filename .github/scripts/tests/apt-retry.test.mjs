import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../apt-retry.sh", import.meta.url));

// The runner image's mirror list (runner-images, configure-apt-sources.sh).
const MIRRORS = [
	"http://azure.archive.ubuntu.com/ubuntu/\tpriority:1",
	"https://archive.ubuntu.com/ubuntu/\tpriority:2",
	"https://security.ubuntu.com/ubuntu/\tpriority:3",
	"",
].join("\n");

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

// A fake /etc/apt and a fake dpkg, then the script around a command: `body` is its bash, which reads
// its run's number as $n. `limits` are the two time limits in seconds.
function run(body, { limits = ["5", "5"], sources = {} } = {}) {
	dir = mkdtempSync(join(tmpdir(), "apt-retry-"));
	const apt = join(dir, "apt");
	mkdirSync(join(apt, "sources.list.d"), { recursive: true });
	mkdirSync(join(dir, "bin"));
	writeFileSync(join(apt, "apt-mirrors.txt"), MIRRORS);
	for (const [name, text] of Object.entries(sources))
		writeFileSync(join(apt, "sources.list.d", name), text);
	writeFileSync(join(dir, "bin/dpkg"), `#!/usr/bin/env bash\necho "dpkg $*" >>"${dir}/log"\n`);
	chmodSync(join(dir, "bin/dpkg"), 0o755);
	writeFileSync(
		join(dir, "cmd.sh"),
		`echo "run $*" >>"${dir}/log"\nn=$(grep -c '^run' "${dir}/log")\n${body}\n`,
	);
	const res = spawnSync("bash", [SCRIPT, ...limits, "bash", join(dir, "cmd.sh"), "a b", "c"], {
		encoding: "utf8",
		env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, APT_DIR: apt },
	});
	return {
		code: res.status,
		out: res.stdout + res.stderr,
		log: readFileSync(join(dir, "log"), "utf8").trim().split("\n"),
		mirrors: readFileSync(join(apt, "apt-mirrors.txt"), "utf8"),
		hasSource: (name) => existsSync(join(apt, "sources.list.d", name)),
	};
}

describe("apt-retry.sh", () => {
	it("runs the command once, with its arguments, and leaves the mirrors when it passes", () => {
		const r = run("exit 0");
		expect(r.code).toBe(0);
		expect(r.log).toEqual(["run a b c"]);
		expect(r.mirrors).toBe(MIRRORS);
		expect(r.out).not.toContain("::warning");
	});

	it("removes the packages.microsoft.com sources before the command, and no other", () => {
		const r = run(`[[ ! -e "$APT_DIR/sources.list.d/microsoft-prod.list" ]]`, {
			sources: {
				"microsoft-prod.list": "deb https://packages.microsoft.com/ubuntu/24.04/prod noble main\n",
				"ms.sources": "Types: deb\nURIs: https://packages.microsoft.com/repos/azure-cli/\n",
				"ubuntu.sources": "Types: deb\nURIs: mirror+file:/etc/apt/apt-mirrors.txt\n",
			},
		});
		expect(r.code).toBe(0);
		expect(r.log).toHaveLength(1);
		expect(r.hasSource("ms.sources")).toBe(false);
		expect(r.hasSource("ubuntu.sources")).toBe(true);
	});

	it("tries a failed command once more, without the Azure mirror and after dpkg's repair", () => {
		const r = run(
			`((n == 1)) && exit 100\n! grep -q azure "$APT_DIR/apt-mirrors.txt" && grep -q '//archive' "$APT_DIR/apt-mirrors.txt"`,
		);
		expect(r.code).toBe(0);
		expect(r.log).toEqual(["run a b c", "dpkg --configure -a", "run a b c"]);
		expect(r.out).toContain("::warning title=apt-retry::The apt step failed with exit code 100");
	});

	it("stops a slow command, and what it started, at the first limit, then tries again", () => {
		// The child would write its line after the limit, if it outlived the stop.
		const r = run(
			`((n > 1)) && { sleep 2; exit 0; }\nbash -c 'sleep 2; echo late >>"$0"' "$(dirname "$0")/log"`,
			{
				limits: ["1", "5"],
			},
		);
		expect(r.code).toBe(0);
		expect(r.log).toEqual(["run a b c", "dpkg --configure -a", "run a b c"]);
		expect(r.out).toContain("was stopped at its limit of 1 s");
	});

	it("fails with the command's own code when both runs fail, and never runs a third time", () => {
		const r = run("exit 100");
		expect(r.code).toBe(100);
		expect(r.log.filter((l) => l.startsWith("run"))).toHaveLength(2);
		expect(r.out).toContain("::error title=apt-retry::");
	});

	it.each([[[]], [["60", "120"]], [["60", "zsh", "true"]], [["0", "120", "true"]]])(
		"refuses the arguments %j",
		(args) => {
			const res = spawnSync("bash", [SCRIPT, ...args], { encoding: "utf8" });
			expect(res.status).toBe(2);
			expect(res.stderr).toContain("usage:");
		},
	);
});

describe("the workflows", () => {
	// An apt step outside the script has neither the limit nor the retry (#1384).
	it("ci.yml installs apt packages only through apt-retry.sh", () => {
		const yml = readFileSync(new URL("../../workflows/ci.yml", import.meta.url), "utf8");
		expect(yml).not.toMatch(/--with-deps|sudo apt/);
		expect(yml.match(/apt-retry\.sh \d+ \d+ /g)).toHaveLength(2);
	});
});
