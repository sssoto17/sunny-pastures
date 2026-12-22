// The acceptance suite's one way past HTTP (#877, #878; ADR-0007 section 6, "Acceptance tests"): the
// local stack's admin connection. Two things have no route, by design: giving an account the admin
// role (ADR-0007 section 4), and T10's edits to stored rows. JavaScript, typed in ./database.d.mts,
// because the repo root has no @types/node.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

// postgres.js as apps/web resolves it, so the suite adds no dependency, as tools/load/seed.mjs does.
const appRequire = createRequire(new URL("../../../apps/web/package.json", import.meta.url));

/** Documented in ./database.d.mts. */
export async function withDatabase(url, work) {
	assertLocal(url);
	const { default: postgres } = await import(pathToFileURL(appRequire.resolve("postgres")).href);
	const sql = postgres(url, { max: 1 });
	try {
		return await work(sql);
	} finally {
		await sql.end();
	}
}

// These statements bypass every rule, so they only ever run on this machine's throwaway stack.
function assertLocal(url) {
	const host = URL.canParse(url) ? new URL(url).hostname : "";
	if (host !== "127.0.0.1" && host !== "localhost") {
		throw new Error(
			"The acceptance tests write to a local stack's database only, and ADMIN_DATABASE_URL isn't one. Run pnpm db:env.",
		);
	}
}
