import "server-only";

/** The server's settings, read from the environment once per process (#329, decision 2). */
export interface Config {
	/** The Postgres connection string. A secret: never logged, never sent to a client. */
	databaseUrl: string;
	/** The Supabase API URL, with no trailing slash. The tokens it issues name `<url>/auth/v1`. */
	supabaseUrl: string;
	/** The Supabase publishable key. Public by design, but still never logged (CLAUDE.md, secrets). */
	supabasePublishableKey: string;
	/** `METRICS_ENABLED=true`: the game API writes the MUST-19 metrics (#966). The checks run anyway. */
	metricsEnabled: boolean;
	/**
	 * The per-farm rate limit (T7; #340, #871): the most actions one farm may have accepted in any
	 * second. A whole number of at least 1; `RATE_LIMIT_ACTIONS_PER_SECOND`, or 10 when unset.
	 */
	actionsPerSecond: number;
}

/** The environment the config is read from: `process.env` in a route, a plain object in tests. */
export type Env = Readonly<Record<string, string | undefined>>;

/**
 * Reads the config from `env`. A missing or empty variable is a config error: the deployment is
 * broken, not the request, so it throws, and the message names the variable but never a value
 * (CLAUDE.md, secrets).
 */
export function readConfig(env: Env): Config {
	return {
		databaseUrl: readVariable(env, "DATABASE_URL"),
		supabaseUrl: readUrl(env, "SUPABASE_URL"),
		supabasePublishableKey: readVariable(env, "SUPABASE_PUBLISHABLE_KEY"),
		metricsEnabled: env["METRICS_ENABLED"] === "true",
		actionsPerSecond: readWholeNumber(
			env,
			"RATE_LIMIT_ACTIONS_PER_SECOND",
			defaultActionsPerSecond,
		),
	};
}

/**
 * #340's number (admin, 4 Dec 2026): a fast tapper makes 4–5 actions a second, so 10 leaves
 * headroom and still stops scripted spam. An operational limit, not a game rule, so it lives here
 * and not in content: changing it is no rules-version change.
 */
const defaultActionsPerSecond = 10;

function readVariable(env: Env, name: string): string {
	const value = env[name];
	if (value === undefined || value === "") {
		throw new Error(`Config error: the environment variable ${name} is missing.`);
	}

	return value;
}

// Optional: unset or empty takes the default. Digits only, so "1e3", " 10" or "10.5" is a config
// error rather than a limit nobody meant.
function readWholeNumber(env: Env, name: string, fallback: number): number {
	const value = env[name];
	if (value === undefined || value === "") return fallback;

	const number = Number(value);
	if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
		throw new Error(
			`Config error: the environment variable ${name} is not a whole number of 1 or more.`,
		);
	}

	return number;
}

// The auth module compares a token's `iss` with `<url>/auth/v1` (#332, decision 2), so a stray
// trailing slash would refuse every player.
function readUrl(env: Env, name: string): string {
	const value = readVariable(env, name).replace(/\/+$/, "");
	if (!URL.canParse(value)) {
		throw new Error(`Config error: the environment variable ${name} is not a URL.`);
	}

	return value;
}
