import { describe, expect, it } from "vitest";

import { stateHash } from "../../index.js";
import type { Action, FarmState } from "../../index.js";
import type { AnsweredRow, FarmLog, TimedSnapshot } from "../compareLog.js";
import { createVersions, registry } from "../index.js";
import type { VersionedFarm } from "../index.js";
import { recordings } from "./recordings.js";
import { twoVersions } from "./twoVersions.js";

// Replaying every recorded log took 2.7 to 4.7 s on CI and was cut off at Vitest's 5 s in 3 of 14
// runs on slow runners (23 and 24 Dec 2026). It grows with each released version's logs, so this
// leaves room for more of them.
const recordingsTimeout = 20_000;

const farmId = "farm-1";
const versions = createVersions(twoVersions);
const plant = (plot: number): Action => ({ type: "plant", plot, crop: "wheat" });

/**
 * The log the game would store for these actions, one a second, each under its version: a snapshot
 * after every 2nd action, and a base snapshot where the version steps up (ADR-0006, section 3).
 */
function store(played: readonly (readonly [Action, number])[]): FarmLog {
	const rows: AnsweredRow[] = [];
	const snapshots: TimedSnapshot[] = [];
	const first = played[0]?.[1] ?? versions.current;
	let farm: VersionedFarm = { state: versions.getSim(first).newFarm(farmId), rulesVersion: first };
	for (const [i, [action, rulesVersion]] of played.entries()) {
		const [seq, at] = [i + 1, (i + 1) * 1_000];
		if (rulesVersion > farm.rulesVersion) {
			snapshots.push({ seq: i, at: i * 1_000, ...versions.upgradeTo(farm, rulesVersion) });
		}
		farm = versions.applyRow(farm, { seq, at, action, rulesVersion });
		rows.push({ seq, at, action, rulesVersion, answerHash: stateHash(farm.state) });
		if (seq % 2 === 0) snapshots.push({ seq, at, ...farm });
	}
	return { rows, snapshots };
}

/** Five plots planted across a version upgrade after the third: snapshots at 2, 3 (the base), 4. */
const honest = store([
	[plant(0), 1],
	[plant(1), 1],
	[plant(2), 1],
	[plant(3), 2],
	[plant(4), 2],
]);

const compare = (log: FarmLog) => versions.listMismatches(farmId, log);

/** `honest` with the row at `seq` edited, as straight in the database. */
const editRow = (seq: number, edit: Partial<AnsweredRow>): FarmLog => ({
	...honest,
	rows: honest.rows.map((row) => (row.seq === seq ? { ...row, ...edit } : row)),
});

const editSnapshot = (seq: number, edit: Partial<TimedSnapshot>): FarmLog => ({
	...honest,
	snapshots: honest.snapshots.map((held) => (held.seq === seq ? { ...held, ...edit } : held)),
});

const stateAt = (seq: number): FarmState => {
	const held = honest.snapshots.find((snapshot) => snapshot.seq === seq);
	if (held === undefined) throw new Error(`No snapshot at seq ${String(seq)}.`);

	return held.state;
};

describe("compareLog (MUST-16.3; ADR-0006, section 9)", () => {
	it("finds nothing in the game's own log, across a version upgrade", () => {
		expect(honest.snapshots.map(({ seq, rulesVersion }) => [seq, rulesVersion])).toEqual([
			[2, 1],
			[3, 2],
			[4, 2],
		]);
		expect(compare(honest)).toEqual([]);
		expect(compare({ rows: [], snapshots: [] })).toEqual([]);
	});

	it(
		"finds nothing in any released version's recorded logs, read by today's rules",
		() => {
			const game = createVersions(registry);
			const logs = recordings.flatMap(({ rulesVersion, logs }) =>
				logs.map((log) => ({
					id: log.farmId,
					rows: log.rows.map(({ hash, ...row }) => ({ ...row, rulesVersion, answerHash: hash })),
				})),
			);

			expect(logs.length).toBeGreaterThan(0);
			for (const { id, rows } of logs) {
				expect(game.listMismatches(id, { rows, snapshots: [] }), id).toEqual([]);
			}
		},
		recordingsTimeout,
	);

	it("finds nothing in a snapshot written before its open version's content grew (#938)", () => {
		const { facilities, ...farm } = stateAt(4);

		expect(
			compare(editSnapshot(4, { state: { ...farm, facilities: facilities.slice(0, 2) } })),
		).toEqual([]);
	});

	it("flags an edited action the rules still accept, from its row on", () => {
		expect(compare(editRow(2, { action: plant(5) }))).toEqual([
			"answers that differ from the log: 4 of 5, the first at seq 2",
			"snapshots that differ from the log: 3 of 3, the first at seq 2 under rules version 1",
		]);
	});

	it("flags an edited row after the newest snapshot", () => {
		expect(compare(editRow(5, { at: 5_001 }))).toEqual([
			"answers that differ from the log: 1 of 5, the first at seq 5",
		]);
	});

	it.each([
		["another hash", "0".repeat(64)],
		["none", null],
	])("flags an edited answer holding %s", (_what, answerHash) => {
		expect(compare(editRow(3, { answerHash }))).toEqual([
			"answers that differ from the log: 1 of 5, the first at seq 3",
		]);
	});

	it.each<[string, number, Partial<AnsweredRow>, string]>([
		["an action the rules refuse", 2, { action: plant(0) }, "The rules refused"],
		["an action that isn't one", 2, { action: null as unknown as Action }, ""],
		["a version below the farm's", 5, { rulesVersion: 1 }, "below the farm's 2"],
		["a version nobody released", 4, { rulesVersion: 9 }, "rules version 9 is unknown"],
		["a first row under one", 1, { rulesVersion: 9 }, "rules version 9 is unknown"],
	])("flags %s, and stops there", (_what, seq, edit, reason) => {
		const [stop] = compare(editRow(seq, edit));

		expect(stop).toMatch(new RegExp(`^the log doesn't replay past seq ${String(seq - 1)}: .`, "u"));
		expect(stop?.toLowerCase()).toContain(reason.toLowerCase());
	});

	it("flags lost rows, at the start, inside the log and at its end", () => {
		const without = (seq: number) => ({
			...honest,
			rows: honest.rows.filter((row) => row.seq !== seq),
		});

		expect(compare(without(1))).toEqual([
			"the log doesn't replay past seq 0: seq 2 is where seq 1 belongs.",
		]);
		expect(compare(without(4))).toEqual([
			"the log doesn't replay past seq 3: seq 5 is where seq 4 belongs.",
			"snapshots of an action the log doesn't have: 1 of 3, the first at seq 4 under rules version 2",
		]);
		expect(compare({ ...honest, rows: honest.rows.slice(0, 3) })).toEqual([
			// The base snapshot belongs to the lost row's version, so it has no writer left either.
			"snapshots that differ from the log: 1 of 3, the first at seq 3 under rules version 2",
			"snapshots of an action the log doesn't have: 1 of 3, the first at seq 4 under rules version 2",
		]);
	});

	it.each([0, -1, 1.5])("flags a snapshot at seq %s, which a load would start from", (seq) => {
		const forged = { seq, at: 0, state: { ...stateAt(2), coins: 9 }, rulesVersion: 1 };

		expect(compare({ rows: honest.rows, snapshots: [forged] })).toEqual([
			`snapshots of an action the log doesn't have: 1 of 1, the first at seq ${String(seq)} under rules version 1`,
		]);
	});

	it.each<[string, number, Partial<TimedSnapshot>]>([
		[
			"one coin more, within every bound",
			2,
			{ state: { ...stateAt(2), coins: stateAt(2).coins + 1 } },
		],
		["a state that isn't a farm", 2, { state: null as unknown as FarmState }],
		["another time", 4, { at: 4_001 }],
		["the version after its own, whose upgrade changes nothing here", 2, { rulesVersion: 2 }],
		["a version nobody released", 4, { rulesVersion: 9 }],
	])("flags a snapshot with %s", (_what, seq, edit) => {
		const version = String(edit.rulesVersion ?? (seq === 2 ? 1 : 2));

		expect(compare(editSnapshot(seq, edit))).toEqual([
			`snapshots that differ from the log: 1 of 3, the first at seq ${String(seq)} under rules version ${version}`,
		]);
	});
});
