// The acceptance suite's one use of Docker (T15, #1250). Auth limits requests per IP only when
// GOTRUE_RATE_LIMIT_HEADER names the header that holds the IP, and the Supabase CLI sets none, so the
// local stack never answers 429. This runs the stack's own Auth image beside it, with the stack's
// own settings, supabase/config.toml's limits among them, plus that header. JavaScript, typed in
// ./limitedAuth.d.mts, because the repo root has no @types/node.
import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

// The stack's names, from supabase/config.toml's project_id. The settings hold secrets, so they go
// from one docker command to the other inside the shell, and never reach this process.
const startScript = `
	set -eu
	auth=supabase_auth_sunny-pastures
	image=$(docker inspect --format '{{.Config.Image}}' "$auth")
	docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$auth" |
		docker run --detach --rm --env-file /dev/stdin --env GOTRUE_RATE_LIMIT_HEADER=X-Forwarded-For \\
			--network supabase_network_sunny-pastures --publish 127.0.0.1::9999 "$image"
`;
const healthTimeoutMs = 20_000;

/** Documented in ./limitedAuth.d.mts. */
export async function withLimitedAuth(work) {
	const id = await startAuth();
	try {
		const { stdout } = await run("docker", ["port", id, "9999/tcp"]);
		const url = `http://${stdout.trim()}`;
		await waitForHealth(url);
		return await work(url);
	} finally {
		await run("docker", ["rm", "--force", id]);
	}
}

// Docker's own message can quote a setting, so a failure says only what to check.
async function startAuth() {
	try {
		const { stdout } = await run("sh", ["-c", startScript]);
		return stdout.trim();
	} catch {
		throw new Error(
			"T15 couldn't start a second Auth beside the local stack's. Is Docker running, and the stack up (pnpm db:start)?",
		);
	}
}

async function waitForHealth(url) {
	const deadline = Date.now() + healthTimeoutMs;
	while (Date.now() < deadline) {
		if (await isHealthy(url)) return;

		await sleep(200);
	}
	throw new Error("The second Auth didn't answer its health check in time.");
}

async function isHealthy(url) {
	try {
		return (await globalThis.fetch(`${url}/health`)).ok;
	} catch {
		return false; // Nothing listens yet.
	}
}
