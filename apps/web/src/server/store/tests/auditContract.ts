import { expect, it } from "vitest";

import type { AuditStore, AuditStoreDeps } from "../index";
import { playActions, type MakePlayer, type MakeStore } from "./contract";
import { listRows, makeEntry, newFarm, replay } from "./farms";

// The audit store's contract (MUST-16.2, #878), as ./contract.ts is the game store's: B100's runs it
// as a `db` test and the in-memory one as a `unit` test. A stand-in `rebuildAt` records the history
// it is handed; the real rules meet the store in the store gate.

/** What the store handed `rebuildAt`: the snapshot's and rows' seqs and versions. */
type Handed = Pick<Parameters<AuditStoreDeps["rebuildAt"]>[1], "nextVersion"> & {
	readonly snapshot: { readonly seq: number; readonly rulesVersion: number } | null;
	readonly rows: ReturnType<typeof listRows>;
};

/** Declares the contract's cases; `makeAudits` reads the farms that `makeStore`'s stores write. */
export function describeAuditStore(
	makeStore: MakeStore,
	makeAudits: (rebuildAt: AuditStoreDeps["rebuildAt"]) => AuditStore,
	makePlayer: MakePlayer = () => Promise.resolve(crypto.randomUUID()),
): void {
	/** Rebuilds `farmId` at `t` and returns the store's answer and what it handed `rebuildAt`. */
	async function rebuild(farmId: string, t: number) {
		const handed: Handed[] = [];
		const audits = makeAudits((id, { snapshot, rows, nextVersion }, to) => {
			handed.push({
				snapshot: snapshot && { seq: snapshot.seq, rulesVersion: snapshot.rulesVersion },
				rows: rows.map(({ seq, rulesVersion }) => ({ seq, rulesVersion })),
				nextVersion,
			});
			return { state: { ...replay(id, snapshot, rows), time: to }, rulesVersion: 7 };
		});
		const farm = await audits.stateAt(farmId, t);
		return { farm, handed };
	}

	it("rebuilds a farm from its actions up to and including t, and names the last one", async () => {
		const farmId = await makePlayer();
		const farms = await playActions(makeStore(), farmId, 5);

		const between = await rebuild(farmId, 3_500);

		expect(between.farm).toStrictEqual({
			state: { ...farms[3], time: 3_500 },
			seq: 3,
			rulesVersion: 7,
		});
		expect(between.handed).toEqual([{ snapshot: null, rows: listRows(1, 3, 1), nextVersion: 1 }]);
		expect((await rebuild(farmId, 3_000)).farm.seq).toBe(3);
		expect((await rebuild(farmId, 2_999)).farm.seq).toBe(2);
	});

	it("starts from the newest snapshot by t, never a later one", async () => {
		const farmId = await makePlayer();
		await playActions(makeStore(), farmId, 201);

		expect((await rebuild(farmId, 99_000)).handed).toEqual([
			{ snapshot: null, rows: listRows(1, 99, 1), nextVersion: 1 },
		]);
		expect((await rebuild(farmId, 150_000)).handed).toEqual([
			{ snapshot: { seq: 100, rulesVersion: 1 }, rows: listRows(101, 150, 1), nextVersion: 1 },
		]);
		expect((await rebuild(farmId, 900_000)).handed).toEqual([
			{ snapshot: { seq: 200, rulesVersion: 1 }, rows: listRows(201, 201, 1), nextVersion: null },
		]);
	});

	it("starts from the base snapshot in a release gap the farm has since left (ADR-0006, section 9)", async () => {
		const farmId = await makePlayer();
		await playActions(makeStore(), farmId, 2);
		const version2 = makeStore({ rulesVersion: 2 });
		const { state } = await version2.load(farmId);
		const answer = { seq: 3, hash: "hash-3", rebased: false, retries: 0 };
		await version2.commit(farmId, {
			expectedSeq: 2,
			action: { type: "harvest", plot: 0 },
			at: 9_000,
			idempotencyKey: crypto.randomUUID(),
			next: state,
			answer,
		});

		expect((await rebuild(farmId, 5_000)).handed).toEqual([
			{ snapshot: { seq: 2, rulesVersion: 2 }, rows: [], nextVersion: 2 },
		]);
	});

	it("is a new farm at seq 0 before the first action, and for a farm with none", async () => {
		const [farmId, emptyId] = await Promise.all([makePlayer(), makePlayer()]);
		await playActions(makeStore(), farmId, 1);
		const farm = { state: { ...newFarm(), time: 500 }, seq: 0, rulesVersion: 7 };

		expect(await rebuild(farmId, 500)).toEqual({
			farm,
			handed: [{ snapshot: null, rows: [], nextVersion: 1 }],
		});
		expect(await rebuild(emptyId, 500)).toEqual({
			farm,
			handed: [{ snapshot: null, rows: [], nextVersion: null }],
		});
	});

	it("reads the whole log as stored, across a rules-version upgrade (MUST-16.3, #879)", async () => {
		const farmId = await makePlayer();
		const farms = await playActions(makeStore(), farmId, 100);
		const version2 = makeStore({ rulesVersion: 2 });
		const { state } = await version2.load(farmId);
		const entry = makeEntry(state, 100, 101_000);
		await version2.commit(farmId, entry);

		const { rows, snapshots } = await makeAudits(rebuildNothing).readLog(farmId);

		expect(rows.map(({ seq, rulesVersion }) => ({ seq, rulesVersion }))).toEqual([
			...listRows(1, 100, 1),
			...listRows(101, 101, 2),
		]);
		expect(rows.at(-1)).toStrictEqual({
			seq: 101,
			at: 101_000,
			action: entry.action,
			rulesVersion: 2,
			answerHash: "hash-101",
		});
		// The 100th action's snapshot, and the base snapshot version 2 wrote at the same seq.
		expect(snapshots).toStrictEqual([
			{ seq: 100, at: 100_000, state: farms[100], rulesVersion: 1 },
			{ seq: 100, at: 100_000, state: farms[100], rulesVersion: 2 },
		]);
	});

	it("reads an empty log for a farm with no action", async () => {
		const farmId = await makePlayer();

		expect(await makeAudits(rebuildNothing).readLog(farmId)).toEqual({ rows: [], snapshots: [] });
	});
}

/** For the reads that rebuild no farm. */
const rebuildNothing: AuditStoreDeps["rebuildAt"] = () => {
	throw new Error("readLog doesn't rebuild the farm.");
};
