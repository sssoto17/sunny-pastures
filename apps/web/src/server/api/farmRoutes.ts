import type { Auth } from "@/server/auth";
import { auditFarm, loadFarm, submitAction, type Busy, type GameDeps } from "@/server/game";
import {
	buildErrorResponse,
	buildJsonResponse,
	readActionRequest,
	readAuditRequest,
	readFarmRequest,
	readNameRequest,
	type Problem,
	type ResponseMeta,
} from "@/server/http";
import type { Rules } from "@/server/rules";
import type {
	AuditStore,
	GameStore,
	LatencySample,
	MetricsStore,
	ProfileStore,
} from "@/server/store";
import { createTiming, type Timing } from "@/server/timing";

/**
 * What the game routes are built from, once per process in `createApi`: `game/`'s deps but the
 * per-request `timing`, which each request makes for itself (#394), and the parts that need the
 * environment, which `connect` builds inside each request's handling (#470).
 */
export interface FarmRouteDeps extends Omit<GameDeps, "timing" | "store" | "metrics" | "rules"> {
	readonly rules: GameDeps["rules"] & Pick<Rules, "listFaults" | "listMismatches">;
	/** The server's log, for a store error behind a 503 and a bug behind a 500. Never a body. */
	readonly logError: (error: unknown) => void;
	/**
	 * The parts of the graph that read the environment, built on the first request and memoised by
	 * `api/` (#329, decision 5). Throws a config error while a variable is missing (a deploy without
	 * it): each request calls it inside the same try as its response mapping, so that error is the
	 * contract's 500 with every header, not Next's bare 500 (#470).
	 */
	readonly connect: () => Connection;
	/** Runs `task` after the response: Next's `after()`, outside `total` and any transaction (#966). */
	readonly defer: (task: () => Promise<void>) => void;
}

/** What `connect` builds from the environment: one auth client and one store per process. */
export interface Connection {
	readonly readPlayer: Auth["readPlayer"];
	readonly isAdmin: Auth["isAdmin"];
	readonly store: GameStore;
	/** The metrics' writes (MUST-19), or null while `METRICS_ENABLED` is off (#966). */
	readonly metrics: MetricsStore | null;
	/** The players' display names (MUST-09.5; #872). */
	readonly profiles: ProfileStore;
	/** The audit's reads of a farm's log (MUST-16.2, 16.3; #878, #879). */
	readonly audits: AuditStore;
}

/** The game routes, each from a `Request` to its `Response` (ADR-0007, section 3). */
export interface FarmRoutes {
	/** `GET /api/farm`: 200 `{ farm, player }`. Never writes (MUST-11.5). */
	getFarm(request: Request): Promise<Response>;
	/**
	 * `POST /api/farm/actions`: 200 `{ answer, farm }`, 422 with the sim's reason, or 429 over the
	 * per-farm rate limit (T7).
	 */
	postAction(request: Request): Promise<Response>;
	/** `PUT /api/player`: sets the player's display name; 200 `{ player }` (MUST-09.5; #872). */
	putPlayer(request: Request): Promise<Response>;
	/**
	 * `GET /api/audit?farm=<id>&t=<ms>`: 403 for every caller but the admin (MUST-16.5; #877), one
	 * without a valid session included, before the query is read. The admin gets 200 `{ audit }`,
	 * the farm rebuilt at `t` and checked (MUST-16.2) and its whole log compared with what was
	 * stored beside it (MUST-16.3), or 400 for a `t` after server time (#878).
	 */
	getAudit(request: Request): Promise<Response>;
}

/**
 * The game routes' handlers (#397). Each runs in the order #332 (Q4) sets: `readPlayer` first, so
 * any failure is 401 and says nothing about the request; then `http/`'s checks (415 → 413 → 400);
 * then `game/`. No store call happens before the checks pass. The farm is the verified `PlayerId`
 * only: a query on either route is 400, and the body's exact keys leave no room for a `farmId` (T5).
 * The audit is the one route that names a farm, and only the admin's (#878).
 * Every response, errors included, is built by `http/`, so it carries `Rules-Version`,
 * `Cache-Control: no-store` and `Server-Timing`, rendered after `total` is recorded (MUST-19.1).
 */
export function createFarmRoutes(deps: FarmRouteDeps): FarmRoutes {
	return {
		getFarm: async (request) =>
			await respond(deps, "GET /api/farm", async ({ readPlayer, profiles }, game) => {
				const player = await readPlayer(request);
				if (!player.ok) return unauthorized;

				const checked = readFarmRequest(request);
				if (!checked.ok) return { ok: false, problem: checked.problem };

				// The name rides with the farm, so a first visit knows to ask for one (MUST-09.1).
				const [loaded, name] = await Promise.all([
					loadFarm(game, player.playerId),
					profiles.readName(player.playerId),
				]);
				if (loaded.kind === "busy") return answerBusy(deps, loaded);

				// The body's `player` is the contract's `PlayerProfile` (#872).
				return { ok: true, body: { farm: loaded.farm, player: { name } } };
			}),

		postAction: async (request) =>
			await respond(deps, "POST /api/farm/actions", async ({ readPlayer }, game) => {
				const player = await readPlayer(request);
				if (!player.ok) return unauthorized;

				const checked = await readActionRequest(request);
				if (!checked.ok) return { ok: false, problem: checked.problem };

				// After the body's checks, so 415 and 413 still come first: a query is a 400 (T5).
				const query = readFarmRequest(request);
				if (!query.ok) return { ok: false, problem: query.problem };

				const result = await submitAction(game, player.playerId, checked.value);
				switch (result.kind) {
					case "answered":
						return { ok: true, body: { answer: result.answer, farm: result.farm } };
					case "refused":
						return { ok: false, problem: { error: "refused", reason: result.reason } };
					case "rateLimited":
						return { ok: false, problem: { error: "rate_limited" } };
					case "busy":
						return answerBusy(deps, result);
				}
			}),

		putPlayer: async (request) =>
			await respond(deps, "PUT /api/player", async ({ readPlayer, profiles }) => {
				const player = await readPlayer(request);
				if (!player.ok) return unauthorized;

				const checked = await readNameRequest(request);
				if (!checked.ok) return { ok: false, problem: checked.problem };

				// Names aren't unique (MUST-09.5), so a write has nothing to refuse past the checks.
				await profiles.writeName(player.playerId, checked.value.name);
				return { ok: true, body: { player: { name: checked.value.name } } };
			}),

		// No latency sample: MUST-19.1 measures the players' routes, not the admin's.
		getAudit: async (request) =>
			await respond(deps, null, async ({ isAdmin, audits }, { timing }) => {
				if (!(await isAdmin(request))) return forbidden;

				const checked = readAuditRequest(request, deps.serverTime());
				if (!checked.ok) return { ok: false, problem: checked.problem };

				const { farm, t } = checked.value;
				const result = await auditFarm({ audits, rules: deps.rules, timing }, farm, t);
				return result.kind === "busy"
					? answerBusy(deps, result)
					: { ok: true, body: { audit: result.audit } };
			}),
	};
}

/** A handler's result before it becomes a `Response`: a 200 body, or the problem to send. */
type Outcome =
	{ readonly ok: true; readonly body: object } | { readonly ok: false; readonly problem: Problem };

const unauthorized: Outcome = { ok: false, problem: { error: "unauthorized" } };
const forbidden: Outcome = { ok: false, problem: { error: "forbidden" } };

/**
 * Connects, runs one request's handler inside `total`, then builds its response, so the header
 * holds `total` (#394). A throw, a config error from `connect` included (#470), is logged and
 * answered with 500's fixed message, so no stack trace, SQL or variable name reaches the body
 * (ADR-0007, section 3, "Errors"). A null `route` writes no latency sample.
 */
async function respond(
	deps: FarmRouteDeps,
	route: LatencySample["route"] | null,
	handle: (connection: Connection, game: GameDeps) => Promise<Outcome>,
): Promise<Response> {
	// One recorder per request (#394): it accumulates this request's phases only.
	const timing = createTiming();
	// The rules need no environment, so even a config error's 500 carries their version.
	const meta: ResponseMeta = {
		rulesVersion: deps.rules.rulesVersion,
		serverTiming: () => timing.renderServerTiming(),
	};

	let outcome: Outcome;
	// Set once `connect` succeeds: a config error's 500 has no store to write its sample to.
	const connected: { metrics: MetricsStore | null } = { metrics: null };
	try {
		outcome = await timing.withTiming("total", async () => {
			const connection = deps.connect();
			const { store, metrics } = connection;
			connected.metrics = metrics;
			const game: GameDeps = {
				store,
				rules: deps.rules,
				timing,
				serverTime: deps.serverTime,
				metrics: metrics && { store: metrics, defer: deferWrite.bind(null, deps) },
			};
			return await handle(connection, game);
		});
	} catch (error) {
		deps.logError(error);
		outcome = { ok: false, problem: { error: "internal" } };
	}

	const response = outcome.ok
		? buildJsonResponse(outcome.body, meta)
		: buildErrorResponse(outcome.problem, meta);
	const { metrics } = connected;
	if (metrics !== null && route !== null) {
		const sample = readSample(route, response.status, timing);
		deferWrite(deps, () => metrics.recordLatency(sample));
	}
	return response;
}

/** Runs a metrics write after the response; a failure is logged, never answered (#966). */
function deferWrite(deps: FarmRouteDeps, write: () => Promise<void>): void {
	deps.defer(async () => {
		try {
			await write();
		} catch (error) {
			deps.logError(error);
		}
	});
}

/** The sample of one response: the phases its header carries, read once `total` is recorded. */
function readSample(route: LatencySample["route"], status: number, timing: Timing): LatencySample {
	// `respond` always records `total`, even when the handler throws.
	const { load = null, sim = null, commit = null, total = 0 } = timing.readDurations();
	return { route, status, loadMs: load, simMs: sim, commitMs: commit, totalMs: total };
}

/** 503 `busy`; a store error goes to the server's log, never to the body (ADR-0006, section 8). */
function answerBusy(deps: FarmRouteDeps, busy: Busy): Outcome {
	if (busy.cause === "store") deps.logError(busy.error);

	return { ok: false, problem: { error: "busy" } };
}
