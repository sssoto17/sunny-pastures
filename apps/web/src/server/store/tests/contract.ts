import { expect, it } from "vitest";

import type { FarmState } from "@sunny-pastures/sim";

import type { GameStore, StoreDeps } from "../index";
import { listRows, makeEntry, newFarm, plant, recordReplay, replay } from "./farms";

// The store contract (ADR-0001, "Store interface"; ADR-0007 section 6, "Action-handler tests: an
// in-memory store held to a contract"): one suite that B100 runs as a `db` test and the in-memory
// store as a `unit` test, so the fake can't drift from the store without failing it (Contract
// test). The cases came over from #373's store.db.test.ts as they were (#383).

/**
 * Builds a store with the stand-in rules (`./farms`) at rules version 1, or with the ones a test
 * hands in. Every store it builds sees the same farms, as two deploys share B100's tables, so a
 * store at a later version can load and commit to a farm an earlier one wrote (ADR-0006).
 */
export type MakeStore = (
	rules?: Partial<Pick<StoreDeps, "newFarm" | "replay" | "rulesVersion" | "actionsPerSecond">>,
) => GameStore;

/**
 * A new farm id no other test uses ("Isolation by farm"): a player made on the stack for B100,
 * where every farm belongs to one, and a fresh UUID by default.
 */
export type MakePlayer = () => Promise<string>;

/** Declares the contract's cases on the stores `makeStore` builds; call it inside a `describe`. */
export function describeGameStore(
	makeStore: MakeStore,
	makePlayer: MakePlayer = () => Promise.resolve(crypto.randomUUID()),
): void {
	it("loads a farm with no action as a new farm at seq 0", async () => {
		const farmId = await makePlayer();

		expect(await makeStore().load(farmId)).toEqual({ state: newFarm(), seq: 0, at: 0 });
	});

	it("builds a farm with no action from newFarm, handing it the farm's id", async () => {
		const farmId = await makePlayer();
		const ids: string[] = [];

		await makeStore({
			newFarm: (id) => {
				ids.push(id);
				return newFarm();
			},
		}).load(farmId);

		expect(ids).toEqual([farmId]);
	});

	it("loads a committed farm back as it was committed, types included", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		const entry = makeEntry(newFarm(), 0, 1_000);

		expect(await store.commit(farmId, entry)).toEqual({ kind: "committed", seq: 1 });
		expect(await store.load(farmId)).toStrictEqual({ state: entry.next, seq: 1, at: 1_000 });
	});

	it("gives each commit the next seq, with no gaps (MUST-13.1)", async () => {
		const farmId = await makePlayer();
		const store = makeStore();

		const farms = await playActions(store, farmId, 5);

		expect(await store.load(farmId)).toStrictEqual({ state: farms[5], seq: 5, at: 5_000 });
	});

	it("loads what replaying the whole log from a new farm gives", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		await playActions(store, farmId, 3);
		// The log playActions wrote: makeEntry's action for each seq, at its second.
		const logged = [1, 2, 3].map((seq) => ({
			seq,
			at: seq * 1_000,
			action: plant(seq % 3),
			rulesVersion: 1,
		}));

		expect(await store.load(farmId)).toStrictEqual({
			state: replay(farmId, null, logged),
			seq: 3,
			at: 3_000,
		});
	});

	it("conflicts on a stale or skipped expectedSeq, and writes nothing (MUST-13.3)", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		const [, first] = await playActions(store, farmId, 1);
		const stale = makeEntry(newFarm(), 0, 2_000);
		const ahead = makeEntry(newFarm(), 2, 2_000);

		expect(await store.commit(farmId, stale)).toEqual({ kind: "conflict" });
		expect(await store.commit(farmId, ahead)).toEqual({ kind: "conflict" });
		expect(await store.load(farmId)).toStrictEqual({ state: first, seq: 1, at: 1_000 });
		expect(await store.processed(farmId, stale.idempotencyKey)).toBeNull();
		expect(await store.processed(farmId, ahead.idempotencyKey)).toBeNull();
	});

	it.each([-1, 1.5, Number.NaN, 2 ** 53])(
		"refuses an expectedSeq of %s, and writes nothing",
		async (expectedSeq) => {
			const farmId = await makePlayer();
			const store = makeStore();
			const entry = { ...makeEntry(newFarm(), 0, 1_000), expectedSeq };

			await expect(store.commit(farmId, entry)).rejects.toThrow(RangeError);
			expect((await store.load(farmId)).seq).toBe(0);
		},
	);

	it("refuses an expectedSeq that is a string, as an unchecked request body could send", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		await playActions(store, farmId, 5);
		const entry = { ...makeEntry(newFarm(), 5, 6_000), expectedSeq: "5" as unknown as number };

		await expect(store.commit(farmId, entry)).rejects.toThrow(RangeError);
		expect((await store.load(farmId)).seq).toBe(5);
	});

	it("answers a resent key with the first answer, and writes nothing (MUST-13.2)", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		const first = makeEntry(newFarm(), 0, 1_000);
		await store.commit(farmId, first);
		const resent = { ...makeEntry(first.next, 1, 2_000), idempotencyKey: first.idempotencyKey };

		expect(await store.processed(farmId, first.idempotencyKey)).toEqual(first.answer);
		expect(await store.commit(farmId, resent)).toEqual({ kind: "duplicate", answer: first.answer });
		expect(await store.load(farmId)).toStrictEqual({ state: first.next, seq: 1, at: 1_000 });
	});

	it("finds no answer for a key the farm never used, even one another farm used", async () => {
		const [farmId, otherId] = await Promise.all([makePlayer(), makePlayer()]);
		const store = makeStore();
		const entry = makeEntry(newFarm(), 0, 1_000);
		await store.commit(otherId, entry);

		expect(await store.processed(farmId, entry.idempotencyKey)).toBeNull();
		expect(await store.processed(farmId, crypto.randomUUID())).toBeNull();
	});

	it("commits one of two concurrent commits at the same expectedSeq; the other conflicts (MUST-13.3)", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		await playActions(store, farmId, 2);
		const { state: farm } = await store.load(farmId);
		const left = makeEntry(farm, 2, 3_000);
		const right = makeEntry(farm, 2, 3_001);

		const results = await Promise.all([store.commit(farmId, left), store.commit(farmId, right)]);

		expect(results.map(({ kind }) => kind).sort()).toEqual(["committed", "conflict"]);
		const [winner, loser] = results[0].kind === "committed" ? [left, right] : [right, left];
		expect(await store.processed(farmId, loser.idempotencyKey)).toBeNull();
		expect(await store.load(farmId)).toStrictEqual({ state: winner.next, seq: 3, at: winner.at });
	});

	it("commits a key sent twice at once only once; the other gets the first answer", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		const entry = makeEntry(newFarm(), 0, 1_000);

		const results = await Promise.all([store.commit(farmId, entry), store.commit(farmId, entry)]);

		expect(results).toEqual(
			expect.arrayContaining([
				{ kind: "committed", seq: 1 },
				{ kind: "duplicate", answer: entry.answer },
			]),
		);
		expect((await store.load(farmId)).seq).toBe(1);
	});

	it("replays the whole log up to seq 99, then loads from the snapshot at seq 100", async () => {
		const farmId = await makePlayer();
		const recorded = recordReplay();
		// Commits under an unchanged version never replay, so the calls recorded are the loads' alone.
		const store = makeStore({ replay: recorded.replay });
		const farms = await playActions(store, farmId, 99);

		// No snapshot before seq 100, so any other interval below 100 shows here (B100; ADR-0001).
		expect(await store.load(farmId)).toStrictEqual({ state: farms[99], seq: 99, at: 99_000 });

		let farm = farms[99] ?? newFarm();
		for (let seq = 100; seq <= 130; seq++) {
			const entry = makeEntry(farm, seq - 1, seq * 1_000);
			expect(await store.commit(farmId, entry)).toEqual({ kind: "committed", seq });
			farm = entry.next;
		}

		expect(await store.load(farmId)).toStrictEqual({ state: farm, seq: 130, at: 130_000 });
		expect(recorded.calls).toEqual([
			{ snapshot: null, rows: listRows(1, 99, 1) },
			{ snapshot: { seq: 100, rulesVersion: 1 }, rows: listRows(101, 130, 1) },
		]);
	});

	describeRulesVersions(makeStore, makePlayer);

	describeRateLimit(makeStore, makePlayer);

	it("refuses a farm id or an idempotency key that isn't a UUID, and writes nothing", async () => {
		const farmId = await makePlayer();
		const store = makeStore();
		const entry = makeEntry(newFarm(), 0, 1_000);

		// B100's columns are uuid, so Postgres refuses the value; the fake checks it the same way.
		await expect(store.load(notUuid)).rejects.toThrow();
		await expect(store.processed(notUuid, entry.idempotencyKey)).rejects.toThrow();
		await expect(store.processed(farmId, notUuid)).rejects.toThrow();
		await expect(store.commit(notUuid, entry)).rejects.toThrow();
		await expect(store.commit(farmId, { ...entry, idempotencyKey: notUuid })).rejects.toThrow();
		expect((await store.load(farmId)).seq).toBe(0);
	});
}

/** A value no uuid column takes. */
const notUuid = "farm-1";

/** The contract's rules-version cases (ADR-0006, sections 3, 5 and 8; #535). */
function describeRulesVersions(makeStore: MakeStore, makePlayer: MakePlayer): void {
	it("hands replay a snapshot with no row after it, so the farm still gets its version upgrade", async () => {
		const farmId = await makePlayer();
		const farms = await playActions(makeStore(), farmId, 100);
		const recorded = recordReplay(upgradeTo2);

		const loaded = await makeStore({ replay: recorded.replay, rulesVersion: 2 }).load(farmId);

		expect(loaded).toStrictEqual({ state: markUpgraded(farms[100]), seq: 100, at: 100_000 });
		expect(recorded.calls).toEqual([{ snapshot: { seq: 100, rulesVersion: 1 }, rows: [] }]);
	});

	it("writes the base snapshot with the farm's first action under a later version (ADR-0006, section 3)", async () => {
		const farmId = await makePlayer();
		const farms = await playActions(makeStore(), farmId, 3);
		const version2 = makeStore({ replay: upgradeTo2, rulesVersion: 2 });
		const { state: upgraded } = await version2.load(farmId);
		const entry = makeEntry(upgraded, 3, 4_000);

		expect(await version2.commit(farmId, entry)).toEqual({ kind: "committed", seq: 4 });

		// The base at seq 3 holds the farm after its version upgrade, so a load starts from it and
		// replays only the version 2 row; no replay that doesn't upgrade could give `upgraded` back.
		const recorded = recordReplay();
		const loaded = await makeStore({ replay: recorded.replay, rulesVersion: 2 }).load(farmId);
		expect(upgraded).toStrictEqual(markUpgraded(farms[3]));
		expect(loaded).toStrictEqual({ state: entry.next, seq: 4, at: 4_000 });
		expect(recorded.calls).toEqual([
			{ snapshot: { seq: 3, rulesVersion: 2 }, rows: [{ seq: 4, rulesVersion: 2 }] },
		]);
	});

	it("writes no base snapshot for a farm with no action before the later version", async () => {
		const farmId = await makePlayer();
		await playActions(makeStore({ rulesVersion: 2 }), farmId, 2);
		const recorded = recordReplay();

		await makeStore({ replay: recorded.replay, rulesVersion: 2 }).load(farmId);

		expect(recorded.calls).toEqual([{ snapshot: null, rows: listRows(1, 2, 2) }]);
	});

	it("refuses a commit under a version below the farm's latest, and writes nothing (ADR-0006, section 8)", async () => {
		const farmId = await makePlayer();
		const [, , next] = await playActions(makeStore({ rulesVersion: 2 }), farmId, 2);
		const older = makeStore({ rulesVersion: 1 });
		const entry = makeEntry(next ?? newFarm(), 2, 3_000);

		await expect(older.commit(farmId, entry)).rejects.toThrow(
			"Store error: the farm's latest action is under rules version 2, above this store's 1.",
		);
		expect((await makeStore({ rulesVersion: 2 }).load(farmId)).seq).toBe(2);
		expect(await older.processed(farmId, entry.idempotencyKey)).toBeNull();
	});

	it("throws when replay throws, as on a version the rules don't know (ADR-0006, section 8)", async () => {
		const farmId = await makePlayer();
		await playActions(makeStore({ rulesVersion: 2 }), farmId, 1);
		const unknown = makeStore({
			replay: () => {
				throw new Error("Replay error: rules version 2 is unknown here, which knows 1 to 1.");
			},
		});

		await expect(unknown.load(farmId)).rejects.toThrow("rules version 2 is unknown here");
	});
}

/**
 * The contract's rate-limit cases (T7; #871), on a store built with the config's 10 actions per
 * second: 10 actions 100 ms apart fill one second, from 10_000 to 10_900.
 */
function describeRateLimit(makeStore: MakeStore, makePlayer: MakePlayer): void {
	const makeLimitedStore = () => makeStore({ actionsPerSecond: 10 });

	it("refuses the 11th action within a second as rateLimited, and writes nothing (T7)", async () => {
		const farmId = await makePlayer();
		const store = makeLimitedStore();
		const farms = await playActionsAt(store, farmId, burst);
		const eleventh = makeEntry(farms[10] ?? newFarm(), 10, 10_999);

		expect(await store.commit(farmId, eleventh)).toEqual({ kind: "rateLimited" });
		expect(await store.load(farmId)).toStrictEqual({ state: farms[10], seq: 10, at: 10_900 });
		expect(await store.processed(farmId, eleventh.idempotencyKey)).toBeNull();
	});

	it("commits again once the oldest of the 10 is a full second old", async () => {
		const farmId = await makePlayer();
		const store = makeLimitedStore();
		const farms = await playActionsAt(store, farmId, burst);

		// The window is the second up to the action's own time: 10_000 is no longer in (10_000, 11_000].
		const entry = makeEntry(farms[10] ?? newFarm(), 10, 11_000);
		expect(await store.commit(farmId, entry)).toEqual({ kind: "committed", seq: 11 });
	});

	it("answers a key the farm already used with its first answer, even over the limit", async () => {
		const farmId = await makePlayer();
		const store = makeLimitedStore();
		const first = makeEntry(newFarm(), 0, 10_000);
		await store.commit(farmId, first);
		const farms = await playActionsAt(store, farmId, burst.slice(1), first.next);
		const resent = {
			...makeEntry(farms.at(-1) ?? newFarm(), 10, 10_999),
			idempotencyKey: first.idempotencyKey,
		};

		expect(await store.commit(farmId, resent)).toEqual({ kind: "duplicate", answer: first.answer });
	});

	it("counts each farm's actions apart", async () => {
		const [farmId, otherId] = await Promise.all([makePlayer(), makePlayer()]);
		const store = makeLimitedStore();
		await playActionsAt(store, farmId, burst);

		expect(await store.commit(otherId, makeEntry(newFarm(), 0, 10_999))).toEqual({
			kind: "committed",
			seq: 1,
		});
	});

	it("takes its limit from the deps it is built with", async () => {
		const farmId = await makePlayer();
		const store = makeStore({ actionsPerSecond: 2 });
		const farms = await playActionsAt(store, farmId, [10_000, 10_500]);

		expect(await store.commit(farmId, makeEntry(farms[2] ?? newFarm(), 2, 10_999))).toEqual({
			kind: "rateLimited",
		});
	});
}

/** 10 action times 100 ms apart, all within one second: the config's limit, filled. */
const burst = Array.from({ length: 10 }, (_, i) => 10_000 + i * 100);

/**
 * Commits one action at each of `ats` to `farmId`, from the seq it is at and the farm `from` (a
 * new farm by default), and returns the farm after each (index 0 is `from`).
 */
async function playActionsAt(
	store: GameStore,
	farmId: string,
	ats: readonly number[],
	from: FarmState = newFarm(),
) {
	const { seq: start } = await store.load(farmId);
	let farm = from;
	const farms = [farm];
	for (const [i, at] of ats.entries()) {
		const seq = start + i + 1;
		const entry = makeEntry(farm, seq - 1, at);
		expect(await store.commit(farmId, entry)).toEqual({ kind: "committed", seq });
		farm = entry.next;
		farms.push(farm);
	}
	return farms;
}

/** A stand-in for version 2's rules: the stand-in replay, then a mark for the version upgrade. */
const upgradeTo2: StoreDeps["replay"] = (farmId, snapshot, rows) =>
	markUpgraded(replay(farmId, snapshot, rows));

/** The stand-in's version upgrade: 7 coins, which no stand-in action gives. */
function markUpgraded(farm: FarmState | undefined): FarmState {
	return { ...(farm ?? newFarm()), coins: 7 };
}

/**
 * Commits `count` actions to `farmId` from seq 1, one a second, and returns the farm after each
 * (index 0 is the new farm), as the game loop computed it.
 */
export async function playActions(store: GameStore, farmId: string, count: number) {
	let farm = newFarm();
	const farms = [farm];
	for (let seq = 1; seq <= count; seq++) {
		const entry = makeEntry(farm, seq - 1, seq * 1_000);
		expect(await store.commit(farmId, entry)).toEqual({ kind: "committed", seq });
		farm = entry.next;
		farms.push(farm);
	}
	return farms;
}
