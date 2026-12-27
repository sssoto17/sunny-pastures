import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

import { mulberry32, stateHash, type Action, type FarmState } from "@sunny-pastures/sim";
import { registry } from "@sunny-pastures/sim/versions";

import { createRules } from "@/server/rules";

import { createPlayer, readStack } from "../../db/tests/stack";
import { createAuditStore, createStore } from "../index";

// The store half of ADR-0001's determinism gate (ADR-0007 section 6, "The store gate"; #383): the
// recorded script plays through B100 on the local stack with the real rules, and the farm B100
// loads back must be the farm the sim computed in memory, ending on the recorded hash (Golden
// master). `ci / determinism` plays the same script through the sim alone, with no stack, and this
// test checks the in-memory farm's hash on its own first, so if both are green up to there and a
// load is red, the store (or the rules' `replay`, which loads run through) is at fault. This file
// reads the script and its hash, and writes neither: `determinism-gate.mjs --record` and
// `--update` own them.

/** A recorded script, as `packages/sim/src/sim/tests/playScript.ts` reads it. */
interface Script {
	readonly farmId: string;
	readonly steps: readonly { readonly action: Action; readonly at: number }[];
}

// Read from the sim's tests/ as files, not imported from playScript.ts: a module's tests reach
// another module only through its entry (docs/agents/code-style.md, "Tests"), the sim's test
// helpers aren't part of its package entry, and a file read can't write back. `Script` repeats
// playScript.ts's type.
const simTests = new URL("../../../../../../packages/sim/src/sim/tests/", import.meta.url);
const script = JSON.parse(
	readFileSync(new URL("determinismScript.json", simTests), "utf8"),
) as Script;
const recordedHash = readFileSync(new URL("determinismScript.hash", simTests), "utf8").trim();

const db = drizzle(postgres(readStack().databaseUrl));

afterAll(async () => {
	await db.$client.end();
});

// Version 1 alone: the recorded hash is the sim gate's, which plays the script under version 1's
// content (playScript.ts), and version 2's order draws differ since corn and cow feed (#857).
const rules = createRules({ first: registry.first, later: [] });

/** B100's snapshot interval (ADR-0001), where `load` starts from a snapshot instead of seq 0. */
const snapshotEvery = 100;

/** The wait the sim gate requires the script to hold (determinism-gate.mjs): 8 hours. */
const gapMs = 8 * 60 * 60 * 1_000;

/** Enough for some 500 commits and a few loads, each a round trip to the stack. */
const gateTimeout = 120_000;

describe("the store gate (B100 with the slice's rules)", () => {
	it(
		"loads back the farm the sim computed, at every snapshot, after the 8-hour gap and at the end, ending on the recorded hash",
		async () => {
			const playerId = await createPlayer();
			// Seeded from the script's id, not the player's (which production uses, MUST-10.3): the
			// recorded hash is for the script's farm, and the player id is only the uuid B100's
			// foreign key needs. This `newFarm` and `replay` ignore the id the store hands them;
			// the contract suite checks that the store hands `newFarm` the farm's id.
			const store = createStore({
				db,
				newFarm: () => rules.newFarm(script.farmId),
				replay: (_playerId, snapshot, rows) => rules.replay(script.farmId, snapshot, rows),
				rulesVersion: rules.rulesVersion,
				// The script's steps are 5 s or more apart, so the config's limit never applies (T7).
				actionsPerSecond: 10,
			});
			const afterGap = findGap(script.steps);
			expect(afterGap, "the step after the 8-hour gap").toBeGreaterThan(0);
			let farm = rules.newFarm(script.farmId);
			let seq = 0;
			let at = 0;
			let isGapChecked = false;
			let refused = 0;
			const checked: string[] = [];
			/** The farm after each accepted step, the new one first, for the `stateAt` checks. */
			const played = [{ farm, seq, at }];

			async function expectLoaded(when: string): Promise<FarmState> {
				checked.push(when);
				const loaded = await store.load(playerId);
				expect(loaded, `load() ${when}`).toStrictEqual({ state: farm, seq, at });
				return loaded.state;
			}

			for (const [i, step] of script.steps.entries()) {
				// Offered to the rules as the game loop would; a refused step is never committed.
				const result = rules.sim.apply(farm, step.action, step.at);
				if (!result.ok) {
					refused++;
					continue;
				}

				const next: FarmState = result.state;
				const committed = await store.commit(playerId, {
					expectedSeq: seq,
					action: step.action,
					at: step.at,
					idempotencyKey: crypto.randomUUID(),
					next,
					answer: { seq: seq + 1, hash: stateHash(next), rebased: false, retries: 0 },
				});
				expect(committed, `commit of step ${String(i)}`).toEqual({
					kind: "committed",
					seq: seq + 1,
				});
				[farm, seq, at] = [next, seq + 1, step.at];
				played.push({ farm, seq, at });

				// Before the first snapshot, a load is the new farm plus a replay of every row.
				if (seq === 1 || seq === snapshotEvery - 1) await expectLoaded(`at seq ${String(seq)}`);
				if (seq % snapshotEvery === 0) await expectLoaded(`at snapshot seq ${String(seq)}`);
				if (i >= afterGap && !isGapChecked) {
					isGapChecked = true;
					await expectLoaded(`after the 8-hour gap, at seq ${String(seq)}`);
				}
			}
			// The sim's half first: the farm computed in memory is the recorded one, so a red load
			// below isn't the sim's (ci / determinism checks the same in two processes).
			expect(stateHash(farm), "the in-memory farm's hash").toBe(recordedHash);
			expect({ accepted: seq, refused }).toEqual({ accepted: 475, refused: 25 });
			const end = await expectLoaded(`at the end, at seq ${String(seq)}`);

			// What the gate covered, so a script re-recorded short of a snapshot or a gap can't pass
			// it quietly: from a new farm, four snapshots and the gap, as recorded on 21 Nov 2026.
			expect(checked).toEqual([
				"at seq 1",
				"at seq 99",
				"at snapshot seq 100",
				"at snapshot seq 200",
				expect.stringMatching(/^after the 8-hour gap/u),
				"at snapshot seq 300",
				"at snapshot seq 400",
				expect.stringMatching(/^at the end/u),
			]);
			expect(stateHash(end), "the loaded farm's hash").toBe(recordedHash);

			// ADR-0001's audit half of the gate (MUST-16.2, #878): `stateAt` rebuilds the farm the sim
			// has at 10 random times and in the middle of the 8-hour gap.
			const audits = createAuditStore({
				db,
				rebuildAt: (_playerId, history, t) => rules.rebuildAt(script.farmId, history, t),
			});
			for (const t of [findStepTime(afterGap) - gapMs / 2, ...drawTimes(10)]) {
				const last = played.findLast((entry) => entry.at <= t) ?? played[0];
				const rebuilt = await audits.stateAt(playerId, t);
				expect(rebuilt, `stateAt(${String(t)})`).toStrictEqual({
					state: last && rules.sim.advance(last.farm, t),
					seq: last?.seq,
					rulesVersion: rules.rulesVersion,
				});
				expect(rules.listFaults(rebuilt), `the faults at ${String(t)}`).toEqual([]);
			}

			// MUST-16.3 (#879): the script's 475 answers and 4 snapshots all match its log.
			const log = await audits.readLog(playerId);
			expect([log.rows.length, log.snapshots.length]).toEqual([475, 4]);
			expect(rules.listMismatches(script.farmId, log)).toEqual([]);
		},
		gateTimeout,
	);
});

// T10 (MUST-16.4, #879): what the audit finds after a row is edited straight in the database, as
// postgres, since game_api may not update either table. In this file because it needs the real rules
// and the store together (.fallowrc.jsonc, `storeGate`).
describe("the audit's log against the snapshots (T10)", () => {
	const admin = postgres(readStack().adminDatabaseUrl, { max: 1 });
	const before = createRules({ first: registry.first, later: registry.later.slice(0, 1) });
	const now = createRules(registry);

	afterAll(async () => {
		await admin.end();
	});

	/** A new farm with three plots planted under version 2, then two under the current version. */
	async function playAcrossUpgrade(): Promise<string> {
		const farmId = await createPlayer();
		for (const [i, played] of [before, before, before, now, now].entries()) {
			const store = createStore({ db, actionsPerSecond: 10, ...played });
			const { state, seq } = await store.load(farmId);
			const [action, at]: [Action, number] = [
				{ type: "plant", plot: i, crop: "wheat" },
				(i + 1) * 1_000,
			];
			const result = played.sim.apply(state, action, at);
			if (!result.ok) throw new Error(result.reason);

			const hash = stateHash(result.state);
			await store.commit(farmId, {
				expectedSeq: seq,
				action,
				at,
				idempotencyKey: crypto.randomUUID(),
				next: result.state,
				answer: { seq: seq + 1, hash, rebased: false, retries: 0 },
			});
		}
		return farmId;
	}

	async function audit(farmId: string): Promise<readonly string[]> {
		const log = await createAuditStore({ db, rebuildAt: now.rebuildAt }).readLog(farmId);
		expect([log.rows.length, log.snapshots.length]).toEqual([5, 1]);
		return now.listMismatches(farmId, log);
	}

	it("doesn't flag an untouched farm across a rules-version upgrade (MUST-16.3)", async () => {
		expect(await audit(await playAcrossUpgrade())).toEqual([]);
	});

	it.each([
		[
			"a logged action, to one the rules also accept",
			(id: string) =>
				admin`update game.actions set action = jsonb_set(action, '{plot}', '5')
					where farm_id = ${id} and seq = 2`,
			"answers that differ from the log: 4 of 5, the first at seq 2",
		],
		[
			"a logged action's time",
			(id: string) => admin`update game.actions set at = at + 1 where farm_id = ${id} and seq = 5`,
			"answers that differ from the log: 1 of 5, the first at seq 5",
		],
		[
			"a stored answer",
			(id: string) =>
				admin`update game.actions set answer = 'null' where farm_id = ${id} and seq = 5`,
			"answers that differ from the log: 1 of 5, the first at seq 5",
		],
		[
			"a snapshot, to a farm with one coin more",
			(id: string) =>
				admin`update game.snapshots set state = jsonb_set(state, '{coins}',
					to_jsonb((state ->> 'coins')::integer + 1)) where farm_id = ${id}`,
			`snapshots that differ from the log: 1 of 1, the first at seq 3 under rules version ${String(now.rulesVersion)}`,
		],
	])("flags an edit to %s (MUST-16.4)", async (_what, edit, finding) => {
		const farmId = await playAcrossUpgrade();

		expect((await edit(farmId)).count).toBe(1);

		expect(await audit(farmId)).toContain(finding);
	});
});

/** The index of the first step sent 8 hours or more after the one before it, or -1. */
function findGap(steps: Script["steps"]): number {
	return steps.findIndex((step, i) => i > 0 && step.at - (steps[i - 1]?.at ?? step.at) >= gapMs);
}

/** The time of the script's step `index`. */
function findStepTime(index: number): number {
	return script.steps[index]?.at ?? NaN;
}

/**
 * `count` random times from a fixed seed, each up to a minute after a random step: drawn over the
 * whole script, most would land in its gap.
 */
function drawTimes(count: number): number[] {
	const times: number[] = [];
	let stream = 878;
	while (times.length < count) {
		const { next, value } = mulberry32(stream);
		stream = next;
		times.push(findStepTime(value % script.steps.length) + (value % 60_000));
	}
	return times;
}
