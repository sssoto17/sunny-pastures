import { describe, expect, it, vi } from "vitest";

import { currentContent, currentRulesVersion, stateHash, type Action } from "@sunny-pastures/sim";
import { registry, type Registry } from "@sunny-pastures/sim/versions";

import type { PlayerId, PlayerResult } from "@/server/auth";
import { createRules, type Rules } from "@/server/rules";
import type { AuditStore, FarmAt, FarmLog, GameStore } from "@/server/store";

import { createMemoryMetrics, type MemoryMetrics } from "../../store/tests/memoryMetrics";
import { createMemoryProfiles } from "../../store/tests/memoryProfiles";
import {
	createMemoryAuditStore,
	createMemoryFarms,
	createMemoryStore,
} from "../../store/tests/memoryStore";
import { createFarmRoutes, type Connection, type FarmRouteDeps } from "../farmRoutes";
import { expectContract500 } from "./helpers";

const rules = createRules(registry);
const plantWheat: Action = { type: "plant", plot: 0, crop: "wheat" };
// The farm the routes' clock starts at: 1 s after the epoch, as in game/'s tests.
const serverTime = 1_000;

describe("GET /api/farm (getFarm)", () => {
	it("answers 200 with the player's farm and the headers every response carries", async () => {
		const { routes, playerId } = setUp();

		const response = await routes.getFarm(buildGetRequest());

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			farm: { seq: 0, at: 0, state: rules.newFarm(playerId), rulesVersion: currentRulesVersion },
			player: { name: null },
		});
		expectContractHeaders(response, ["load", "total"]);
	});

	it("returns the player's display name with the farm once they have set one (#872)", async () => {
		const { routes, playerId, profiles } = setUp();
		await profiles.writeName(playerId, "Clover");

		const response = await routes.getFarm(buildGetRequest());

		expect(await response.json()).toMatchObject({ player: { name: "Clover" } });
	});

	it("answers 401 before any other check when the player can't be read (#332, Q4)", async () => {
		const { routes, store } = setUp({ player: { ok: false } });

		const response = await routes.getFarm(buildGetRequest("?farm=other"));

		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({
			error: "unauthorized",
			message: "The request has no valid session. Sign in again.",
		});
		expectContractHeaders(response, ["total"]);
		expectNoStoreCall(store);
	});

	it("answers 400 to a query naming a farm, and reads nothing (T5)", async () => {
		const { routes, store } = setUp();

		const response = await routes.getFarm(buildGetRequest(`?farm=${crypto.randomUUID()}`));

		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ error: "bad_request" });
		expectContractHeaders(response, ["total"]);
		expectNoStoreCall(store);
	});

	it("answers 503 busy and logs the cause when the store throws (ADR-0006, section 8)", async () => {
		const error = new Error("Store error: rules version 3 is unknown.");
		const { routes, store, logged } = setUp();
		vi.spyOn(store, "load").mockRejectedValue(error);

		const response = await routes.getFarm(buildGetRequest());

		expect(response.status).toBe(503);
		expect(response.headers.get("Retry-After")).toBe("1");
		expect(await response.json()).toEqual({
			error: "busy",
			message: "The farm is busy. Try again in a moment.",
		});
		expectContractHeaders(response, ["load", "total"]);
		expect(logged).toEqual([error]);
	});

	it("answers 503 busy for a farm a newer deploy moved to a rules version this one doesn't know (ADR-0006, section 8)", async () => {
		const farms = createMemoryFarms();
		const playerId = crypto.randomUUID() as PlayerId;
		// A deploy one version ahead commits first, as in the overlap of a deploy.
		const newer = createRules(nextVersion);
		const newerStore = createMemoryStore({ ...pickStoreRules(newer), farms });
		const { state } = await newerStore.load(playerId);
		const planted = newer.sim.apply(state, plantWheat, serverTime);
		if (!planted.ok) throw new Error(planted.reason);

		await newerStore.commit(playerId, {
			expectedSeq: 0,
			action: plantWheat,
			at: serverTime,
			idempotencyKey: crypto.randomUUID(),
			next: planted.state,
			answer: { seq: 1, hash: stateHash(planted.state), rebased: false, retries: 0 },
		});
		const store = createMemoryStore({ ...pickStoreRules(rules), farms });
		const metrics = null;
		const { routes, logged } = setUp({
			player: { ok: true, playerId },
			connect: () => ({
				readPlayer: () => Promise.resolve({ ok: true, playerId }),
				isAdmin: () => Promise.resolve(false),
				store,
				metrics,
				profiles: createMemoryProfiles(),
				audits: createMemoryAuditStore({ farms, rebuildAt: rules.rebuildAt }),
			}),
		});

		const [farm, action] = [
			await routes.getFarm(buildGetRequest()),
			await routes.postAction(buildPostRequest({ action: plantWheat, expectedSeq: 0 })),
		];

		expect([farm.status, action.status]).toEqual([503, 503]);
		expect(await farm.json()).toMatchObject({ error: "busy" });
		expect(farm.headers.get("Rules-Version")).toBe(String(currentRulesVersion));
		// Logged once per request: the load's store error, naming the version it doesn't know.
		const unknown = `rules version ${String(currentRulesVersion + 1)} is unknown here`;
		expect(logged.map(String)).toEqual([
			expect.stringContaining(unknown),
			expect.stringContaining(unknown),
		]);
	});

	it("answers 500 with a fixed message, and logs the error, when something throws", async () => {
		const error = new Error("secret detail: SELECT * FROM actions");
		const { routes, logged } = setUp({ readPlayer: () => Promise.reject(error) });

		const response = await routes.getFarm(buildGetRequest());

		expect(response.status).toBe(500);
		expect(logged).toHaveLength(1);
		await expectContract500(response, "secret");
		expect(response.headers.get("Retry-After")).toBeNull();
		expect(logged).toEqual([error]);
	});

	it("answers the contract's 500, and logs the error, when connecting throws a config error (#470)", async () => {
		const error = new Error("Config error: DATABASE_URL is missing.");
		const { routes, logged } = setUp({
			connect: () => {
				throw error;
			},
		});

		const response = await routes.getFarm(buildGetRequest());

		expect(response.status).toBe(500);
		expect(response.headers.get("Retry-After")).toBeNull();
		await expectContract500(response, "DATABASE_URL");
		expect(logged).toHaveLength(1);
		expect(logged).toEqual([error]);
	});
});

describe("POST /api/farm/actions (postAction)", () => {
	it("answers 200 with the answer and the committed farm, timing every phase", async () => {
		const { routes, playerId } = setUp();

		const response = await routes.postAction(
			buildPostRequest({ action: plantWheat, expectedSeq: 0 }),
		);

		expect(response.status).toBe(200);
		const applied = rules.sim.apply(rules.newFarm(playerId), plantWheat, serverTime);
		if (!applied.ok) throw new Error("Expected the slice's rules to accept planting wheat.");

		expect(await response.json()).toEqual({
			answer: { seq: 1, hash: stateHash(applied.state), rebased: false, retries: 0 },
			farm: { seq: 1, at: serverTime, state: applied.state, rulesVersion: currentRulesVersion },
		});
		expectContractHeaders(response, ["load", "sim", "commit", "total"]);
	});

	it("answers a resent key with its first answer unchanged (MUST-13.2)", async () => {
		const { routes } = setUp();
		const key = crypto.randomUUID();
		const first = await routes.postAction(
			buildPostRequest({ action: plantWheat, expectedSeq: 0 }, { key }),
		);

		const resent = await routes.postAction(
			buildPostRequest({ action: plantWheat, expectedSeq: 0 }, { key }),
		);

		expect(resent.status).toBe(200);
		const [firstBody, resentBody] = (await Promise.all([first.json(), resent.json()])) as [
			{ answer: unknown },
			{ answer: unknown },
		];
		expect(resentBody.answer).toEqual(firstBody.answer);
	});

	it("checks the player before the body: 401 even for a request that is wrong in every way", async () => {
		const { routes, store } = setUp({ player: { ok: false } });

		const response = await routes.postAction(
			buildPostRequest("x".repeat(5000), { contentType: "text/plain", key: "not-a-uuid" }),
		);

		expect(response.status).toBe(401);
		expect(await response.json()).toMatchObject({ error: "unauthorized" });
		expectNoStoreCall(store);
	});

	it.each([
		{
			name: "a body that isn't JSON → 415",
			request: () => buildPostRequest("x".repeat(5000), { contentType: "text/plain" }),
			status: 415,
			error: "unsupported_media_type",
		},
		{
			name: "a body over 4 KiB → 413",
			request: () => buildPostRequest(`{"pad":"${"x".repeat(5000)}"}`, { key: "not-a-uuid" }),
			status: 413,
			error: "too_large",
		},
		{
			name: "a missing Idempotency-Key → 400",
			request: () => buildPostRequest({ action: plantWheat, expectedSeq: 0 }, { key: null }),
			status: 400,
			error: "bad_request",
		},
		{
			name: "a body naming a farm (farmId) → 400 (T5)",
			request: () =>
				buildPostRequest({ action: plantWheat, expectedSeq: 0, farmId: crypto.randomUUID() }),
			status: 400,
			error: "bad_request",
		},
		{
			name: "a query naming a farm (?farm=) → 400 (T5)",
			request: () =>
				buildPostRequest(
					{ action: plantWheat, expectedSeq: 0 },
					{ query: `?farm=${crypto.randomUUID()}` },
				),
			status: 400,
			error: "bad_request",
		},
		{
			name: "an action carrying a time → 400 (T1)",
			request: () => buildPostRequest({ action: { ...plantWheat, at: 0 }, expectedSeq: 0 }),
			status: 400,
			error: "bad_request",
		},
	])("refuses $name, with no store call", async ({ request, status, error }) => {
		const { routes, store } = setUp();

		const response = await routes.postAction(request());

		expect(response.status).toBe(status);
		expect(await response.json()).toMatchObject({ error });
		expectContractHeaders(response, ["total"]);
		expectNoStoreCall(store);
	});

	it("answers 422 with the sim's reason word for word when the rules refuse (MUST-12.3)", async () => {
		const { routes, playerId } = setUp();
		const offTheFarm: Action = { ...plantWheat, plot: 9999 };
		const refused = rules.sim.apply(rules.newFarm(playerId), offTheFarm, serverTime);
		if (refused.ok) throw new Error("Expected the slice's rules to refuse a plot off the farm.");

		const response = await routes.postAction(
			buildPostRequest({ action: offTheFarm, expectedSeq: 0 }),
		);

		expect(response.status).toBe(422);
		expect(await response.json()).toEqual({ error: "refused", message: refused.reason });
		expectContractHeaders(response, ["load", "sim", "total"]);
	});

	it("answers 503 busy after the 4th conflict, with Retry-After (MUST-13.3)", async () => {
		// Exactly four scripted conflicts: a fifth commit would write, so a retry too many is a 200.
		const { routes, store, logged } = setUp({ conflicts: [true, true, true, true] });

		const response = await routes.postAction(
			buildPostRequest({ action: plantWheat, expectedSeq: 0 }),
		);

		expect(response.status).toBe(503);
		expect(response.headers.get("Retry-After")).toBe("1");
		expect(await response.json()).toMatchObject({ error: "busy" });
		expect(store.commit).toHaveBeenCalledTimes(4);
		expectContractHeaders(response, ["load", "sim", "commit", "total"]);
		expect(logged).toEqual([]);
	});

	it("answers 429 rate_limited with Retry-After over the per-farm rate limit, and writes nothing (T7)", async () => {
		const { routes, store, logged } = setUp({ actionsPerSecond: 1 });
		const first = await routes.postAction(buildPostRequest({ action: plantWheat, expectedSeq: 0 }));
		expect(first.status).toBe(200);

		const response = await routes.postAction(
			buildPostRequest({ action: { ...plantWheat, plot: 1 }, expectedSeq: 1 }),
		);

		expect(response.status).toBe(429);
		expect(response.headers.get("Retry-After")).toBe("1");
		expect(await response.json()).toEqual({
			error: "rate_limited",
			message: "Too many requests. Wait a moment, then try again.",
		});
		expectContractHeaders(response, ["load", "sim", "commit", "total"]);
		expect(store.commit).toHaveBeenCalledTimes(2);
		expect(logged).toEqual([]);
	});

	it("answers 503 busy and logs the cause when the store throws", async () => {
		const error = new Error("Store error: connection lost.");
		const { routes, store, logged } = setUp();
		vi.spyOn(store, "load").mockRejectedValue(error);

		const response = await routes.postAction(
			buildPostRequest({ action: plantWheat, expectedSeq: 0 }),
		);

		expect(response.status).toBe(503);
		expect(logged).toEqual([error]);
	});

	it("answers 500 with a fixed message when the loop throws a bug", async () => {
		const error = new Error("a bug in apply");
		const { routes, logged } = setUp({
			rules: {
				...rules,
				sim: {
					...rules.sim,
					apply: () => {
						throw error;
					},
				},
			},
		});

		const response = await routes.postAction(
			buildPostRequest({ action: plantWheat, expectedSeq: 0 }),
		);

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({
			error: "internal",
			message: "Something went wrong on the server. Try again.",
		});
		expectContractHeaders(response, ["load", "sim", "total"]);
		expect(logged).toEqual([error]);
	});
});

interface SetUpOptions {
	readonly player?: PlayerResult;
	readonly readPlayer?: Connection["readPlayer"];
	readonly isAdmin?: boolean;
	/** The in-memory store's script: entry i makes the i-th commit that would write a conflict. */
	readonly conflicts?: readonly boolean[];
	readonly actionsPerSecond?: number;
	readonly rules?: FarmRouteDeps["rules"];
	readonly connect?: FarmRouteDeps["connect"];
	readonly metrics?: MemoryMetrics | null;
}

/**
 * Routes over the in-memory store that the store contract holds to B100 (ADR-0007, section 6;
 * #470), with a spy on each store method, so a test can see which calls a route made.
 */
function setUp(options: SetUpOptions = {}): {
	routes: ReturnType<typeof createFarmRoutes>;
	store: GameStore;
	audits: AuditStore;
	playerId: PlayerId;
	logged: unknown[];
	deferred: (() => Promise<void>)[];
	profiles: ReturnType<typeof createMemoryProfiles>;
} {
	const playerId = crypto.randomUUID() as PlayerId;
	const player = options.player ?? { ok: true, playerId };
	const farms = createMemoryFarms();
	const store = createMemoryStore({
		...pickStoreRules(rules),
		farms,
		conflicts: options.conflicts ?? [],
		actionsPerSecond: options.actionsPerSecond ?? 10,
	});
	for (const method of ["load", "processed", "commit"] as const) vi.spyOn(store, method);
	const readPlayer = options.readPlayer ?? (() => Promise.resolve(player));
	const isAdmin = () => Promise.resolve(options.isAdmin ?? false);
	const logged: unknown[] = [];
	const deferred: (() => Promise<void>)[] = [];
	const metrics = options.metrics ?? null;
	const audits = createMemoryAuditStore({ farms, rebuildAt: rules.rebuildAt });
	for (const method of ["stateAt", "readLog"] as const) vi.spyOn(audits, method);
	const profiles = createMemoryProfiles();
	vi.spyOn(profiles, "writeName");
	const routes = createFarmRoutes({
		connect: options.connect ?? (() => ({ readPlayer, isAdmin, store, metrics, profiles, audits })),
		defer: (task) => {
			deferred.push(task);
		},
		rules: options.rules ?? rules,
		serverTime: () => serverTime,
		logError: (error) => {
			logged.push(error);
		},
	});
	return { routes, store, audits, playerId, logged, deferred, profiles };
}

describe("GET /api/audit (getAudit)", () => {
	const buildAuditRequest = (query = "") => new Request(`http://app.test/api/audit${query}`);
	/** The farm after `plantWheat` at the routes' clock, 1 s, which is also the latest `t` allowed. */
	const plantOnce = async ({ routes }: ReturnType<typeof setUp>) =>
		await routes.postAction(buildPostRequest({ action: plantWheat, expectedSeq: 0 }));

	it("answers 403 to a signed-in player who isn't the admin (MUST-16.5)", async () => {
		const { routes, store, audits, playerId } = setUp();

		// Their own farm, named as the admin would: the role is asked before the query is read.
		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=0`));

		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({
			error: "forbidden",
			message: "Only the admin can use this route.",
		});
		expectContractHeaders(response, ["total"]);
		expectNoStoreCall(store);
		expect(audits.stateAt).not.toHaveBeenCalled();
		expect(audits.readLog).not.toHaveBeenCalled();
	});

	it("answers the admin a played farm's hash at t, with no invariant broken (MUST-16.2)", async () => {
		const played = setUp({ isAdmin: true });
		await plantOnce(played);
		const { routes, store, playerId } = played;
		const { state } = await store.load(playerId);

		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=1000`));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			audit: {
				farm: playerId,
				t: 1_000,
				seq: 1,
				rulesVersion: currentRulesVersion,
				hash: stateHash(state),
				faults: [],
				mismatches: [],
			},
		});
		expectContractHeaders(response, ["load", "sim", "total"]);
	});

	it("rebuilds the farm as it was before an action later than t", async () => {
		const played = setUp({ isAdmin: true });
		await plantOnce(played);
		const { routes, playerId } = played;

		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=999`));

		const before = rules.sim.advance(rules.newFarm(playerId), 999);
		expect(await response.json()).toMatchObject({ audit: { seq: 0, hash: stateHash(before) } });
	});

	it("names the invariants a farm breaks", async () => {
		const { routes, audits, playerId } = setUp({ isAdmin: true });
		const state = { ...rules.newFarm(playerId), coins: -5 };
		vi.mocked(audits.stateAt).mockResolvedValue({ state, seq: 3, rulesVersion: 4 });

		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=5`));

		expect(await response.json()).toMatchObject({ audit: { faults: ["coins or XP below 0"] } });
	});

	it("refuses a t after server time with 400, and reads nothing (MUST-16.2)", async () => {
		const { routes, audits, playerId } = setUp({ isAdmin: true });

		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=1001`));

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: "bad_request",
			message: "The time t is later than the server's time.",
		});
		expect(audits.stateAt).not.toHaveBeenCalled();
		expect(audits.readLog).not.toHaveBeenCalled();
	});

	it("flags a farm whose stored answer isn't what its log gives, beside the farm at t (T10, #879)", async () => {
		const played = setUp({ isAdmin: true });
		await plantOnce(played);
		const { routes, audits, playerId } = played;
		const { rows, snapshots } = await audits.readLog(playerId);
		const edited = rows.map((row) => ({ ...row, answerHash: "another hash" }));
		vi.mocked(audits.readLog).mockResolvedValue({ rows: edited, snapshots });

		// The whole log is compared, so an edit later than t is found too.
		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=999`));

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			audit: {
				seq: 0,
				faults: [],
				mismatches: ["answers that differ from the log: 1 of 1, the first at seq 1"],
			},
		});
	});

	const lostRow = { rows: [], snapshots: [{ seq: 100, at: 1, rulesVersion: 1, state: null }] };
	const noFarm = { state: {}, seq: 100, rulesVersion: 1 };
	it.each<[string, (audits: AuditStore) => void]>([
		[
			"the log doesn't replay",
			(audits) => vi.mocked(audits.stateAt).mockRejectedValue(new Error("Replay error: refused.")),
		],
		[
			"its snapshot holds no farm",
			(audits) => vi.mocked(audits.stateAt).mockResolvedValue(noFarm as unknown as FarmAt),
		],
	])("flags a farm it can't rebuild, with null for the farm at t, when %s", async (_why, edit) => {
		const { routes, audits, playerId, logged } = setUp({ isAdmin: true });
		vi.mocked(audits.readLog).mockResolvedValue(lostRow as unknown as FarmLog);
		edit(audits);

		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=5`));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			audit: {
				farm: playerId,
				t: 5,
				seq: null,
				rulesVersion: null,
				hash: null,
				faults: [],
				mismatches: [
					"snapshots of an action the log doesn't have: 1 of 1, the first at seq 100 under rules version 1",
				],
			},
		});
		expect(logged).toEqual([]);
	});

	it.each(["stateAt", "readLog"] as const)(
		"answers 503 and logs the reason when %s fails with nothing to flag",
		async (method) => {
			const error = new Error("Store error: connection refused.");
			const { routes, audits, playerId, logged } = setUp({ isAdmin: true });
			vi.mocked(audits[method]).mockRejectedValue(error);

			const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=5`));

			expect(response.status).toBe(503);
			expect(await response.json()).toMatchObject({ error: "busy" });
			expect(logged).toEqual([error]);
		},
	);

	it("answers 500 when the check of an unflagged farm throws: a bug, not a busy store", async () => {
		const { routes, audits, playerId, logged } = setUp({ isAdmin: true });
		vi.mocked(audits.stateAt).mockResolvedValue(noFarm as unknown as FarmAt);

		const response = await routes.getAudit(buildAuditRequest(`?farm=${playerId}&t=5`));

		expect(response.status).toBe(500);
		expect(logged).toHaveLength(1);
	});

	it("writes no latency sample: MUST-19.1 measures the players' routes", async () => {
		const { routes, deferred } = setUp({ metrics: createMemoryMetrics() });

		await routes.getAudit(buildAuditRequest());

		expect(deferred).toEqual([]);
	});
});

describe("PUT /api/player (putPlayer)", () => {
	it("sets the player's display name, trimmed, and answers it back (MUST-09.5)", async () => {
		const { routes, playerId, profiles } = setUp();

		const response = await routes.putPlayer(buildPutRequest({ name: "  Clover  Hill " }));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ player: { name: "Clover Hill" } });
		expectContractHeaders(response, ["total"]);
		expect(profiles.names.get(playerId)).toBe("Clover Hill");
	});

	it("replaces an earlier name: a name is editable later", async () => {
		const { routes, playerId, profiles } = setUp();

		await routes.putPlayer(buildPutRequest({ name: "Clover" }));
		await routes.putPlayer(buildPutRequest({ name: "Bramble" }));

		expect(profiles.names.get(playerId)).toBe("Bramble");
	});

	it("answers 400, and writes nothing, for a blank or oversized name (T8)", async () => {
		const { routes, profiles } = setUp();

		for (const name of ["  ", "x".repeat(25)]) {
			const response = await routes.putPlayer(buildPutRequest({ name }));
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({
				error: "bad_request",
				message: "A name must be 1 to 24 characters, with no control characters.",
			});
		}
		expect(profiles.writeName).not.toHaveBeenCalled();
	});

	it("answers 401 before any other check, and writes nothing (#332, Q4)", async () => {
		const { routes, profiles } = setUp({ player: { ok: false } });

		const response = await routes.putPlayer(buildPutRequest({ name: "" }));

		expect(response.status).toBe(401);
		expect(profiles.writeName).not.toHaveBeenCalled();
	});

	it("answers the contract's 500, and logs the error, when the write throws", async () => {
		const error = new Error("insert into game.players failed");
		const { routes, profiles, logged } = setUp();
		vi.mocked(profiles.writeName).mockRejectedValue(error);

		const response = await routes.putPlayer(buildPutRequest({ name: "Clover" }));

		await expectContract500(response, "game.players");
		expect(logged).toEqual([error]);
	});
});

describe("the latency samples (MUST-19.1, #966)", () => {
	it("writes one per request on both routes after the response, with its status and phases", async () => {
		const metrics = createMemoryMetrics();
		const { routes, deferred } = setUp({ metrics });

		const responses = [
			await routes.getFarm(buildGetRequest()),
			await routes.postAction(buildPostRequest({ action: plantWheat, expectedSeq: 0 })),
		];
		// Nothing is written until the deferred tasks run, after the responses are built.
		expect(metrics.latency).toEqual([]);
		await Promise.all(deferred.map((task) => task()));

		expect(responses.map((response) => response.status)).toEqual([200, 200]);
		const ms = expect.any(Number) as number;
		const post = "POST /api/farm/actions";
		expect(metrics.latency).toEqual([
			{ route: "GET /api/farm", status: 200, loadMs: ms, simMs: null, commitMs: null, totalMs: ms },
			{ route: post, status: 200, loadMs: ms, simMs: ms, commitMs: ms, totalMs: ms },
		]);
		// The sample holds what the header sent: the same `total`.
		const header = responses[1]?.headers.get("Server-Timing") ?? "";
		expect(header).toContain(`total;dur=${String(metrics.latency[1]?.totalMs)}`);
	});

	it("writes a 401's sample with its status, and null for the phases it never ran", async () => {
		const metrics = createMemoryMetrics();
		const { routes, deferred } = setUp({ metrics, player: { ok: false } });

		await routes.getFarm(buildGetRequest());
		await Promise.all(deferred.map((task) => task()));
		const ms = expect.any(Number) as number;
		const phases = { loadMs: null, simMs: null, commitMs: null, totalMs: ms };
		expect(metrics.latency).toEqual([{ route: "GET /api/farm", status: 401, ...phases }]);
	});

	it("writes an action's report for the player's farm after the response (MUST-19.2)", async () => {
		const metrics = createMemoryMetrics();
		const { routes, deferred, playerId } = setUp({ metrics });
		const report = { predicted: 3, reconciled: 1 };

		await routes.postAction(buildPostRequest({ action: plantWheat, expectedSeq: 0, report }));
		await Promise.all(deferred.map((task) => task()));

		expect(metrics.reports).toEqual([{ farmId: playerId, report }]);
	});

	it("writes nothing, and defers nothing, while metrics are off, though it still checks the report", async () => {
		const { routes, deferred } = setUp({ metrics: null });
		const report = { predicted: 3, reconciled: 1 };

		const responses = [
			await routes.getFarm(buildGetRequest()),
			await routes.postAction(buildPostRequest({ action: plantWheat, expectedSeq: 0, report })),
			await routes.postAction(buildPostRequest({ action: plantWheat, expectedSeq: 1, report: {} })),
		];

		expect(responses.map((response) => response.status)).toEqual([200, 200, 400]);
		expect(deferred).toEqual([]);
	});

	it("logs a failed write and leaves the response as it was", async () => {
		const metrics = createMemoryMetrics();
		const error = new Error("Store error: the metrics insert failed.");
		vi.spyOn(metrics, "recordLatency").mockRejectedValue(error);
		const { routes, deferred, logged } = setUp({ metrics });

		const response = await routes.getFarm(buildGetRequest());
		await Promise.all(deferred.map((task) => task()));

		expect(response.status).toBe(200);
		expect(logged).toEqual([error]);
	});
});

function buildGetRequest(query = ""): Request {
	return new Request(`http://app.test/api/farm${query}`, { headers: buildTokenHeaders() });
}

/** The game's registry with a next version, as the deploy after this one would hold it. */
const nextVersion: Registry = {
	first: registry.first,
	later: [
		...registry.later,
		{ content: currentContent, contentHash: null, upgrade: (farm) => farm, changes: [] },
	],
};

/** What a store takes from the rules, as the composition root hands it (`connectFromEnv`). */
function pickStoreRules({ newFarm, replay, rulesVersion }: Rules) {
	return { newFarm, replay, rulesVersion };
}

function buildPutRequest(body: unknown): Request {
	const headers = buildTokenHeaders();
	headers.set("Content-Type", "application/json");
	return new Request("http://app.test/api/player", {
		method: "PUT",
		headers,
		body: JSON.stringify(body),
	});
}

interface PostOptions {
	readonly contentType?: string;
	readonly key?: string | null;
	readonly query?: string;
}

function buildPostRequest(body: unknown, options: PostOptions = {}): Request {
	const headers = buildTokenHeaders();
	headers.set("Content-Type", options.contentType ?? "application/json");
	const key = options.key === undefined ? crypto.randomUUID() : options.key;
	if (key !== null) headers.set("Idempotency-Key", key);
	return new Request(`http://app.test/api/farm/actions${options.query ?? ""}`, {
		method: "POST",
		headers,
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

// The token is never read here: `readPlayer` is a stub, and auth/ has its own tests (#371).
function buildTokenHeaders(): Headers {
	const headers = new Headers();
	headers.set("Authorization", "Bearer token");
	return headers;
}

/** The route made no store call: `http/`'s checks and auth come first (#332, Q4). */
function expectNoStoreCall(store: GameStore): void {
	expect(store.load).not.toHaveBeenCalled();
	expect(store.processed).not.toHaveBeenCalled();
	expect(store.commit).not.toHaveBeenCalled();
}

/** `Server-Timing` lists exactly `phases`, in order (MUST-19.1), beside the contract's headers. */
function expectContractHeaders(response: Response, phases: readonly string[]): void {
	const timing = response.headers.get("Server-Timing") ?? "";
	expect(timing.split(", ").map((metric) => metric.split(";")[0])).toEqual(phases);
	expect(timing).toMatch(/^(\w+;dur=\d+(\.\d+)?)(, \w+;dur=\d+(\.\d+)?)*$/);
	expect(response.headers.get("Rules-Version")).toBe(String(currentRulesVersion));
	expect(response.headers.get("Cache-Control")).toBe("no-store");
}
