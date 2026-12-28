// The rules-version check (ADR-0006, section 10; #154): for every released version, frozen
// content, recorded logs that still replay, total version upgrades that keep the farm, and the same
// farm across a boundary from the first action or from a base snapshot. It runs over the game's
// registry and over a registry with a boundary in it (twoVersions.ts), recorded here, so the
// assertions are exercised before the game's first release gives them a version to hold.
import fc from "fast-check";
import { describe, expect, inject, it, vi } from "vitest";

import { farmId, pickFarm, timedActions } from "../../state/tests/farms.js";
import { requireProvided } from "../../state/tests/provided.js";
import { createVersions, listVersions, registry } from "../index.js";
import type { Registry } from "../index.js";
import {
	listBoundaryFaults,
	listFirstActionFaults,
	listFrozenFaults,
	listMergedFaults,
	listReplayFaults,
	listUpgradeFaults,
} from "./check.js";
import { recordLogs } from "./record.js";
import type { RecordedLog, Recording } from "./record.js";
import { recordings } from "./recordings.js";
import { twoVersions } from "./twoVersions.js";

const params = requireProvided("fastCheck", inject("fastCheck"));
// #200: the timeout scales with the run count; Vitest resets it after this file.
vi.setConfig({ testTimeout: inject("propertyTimeout") });

/**
 * How many continuations of each log assertion 4 replays from the first action through every row
 * (#977): each costs a replay of the whole log, so the property itself replays the old rows once.
 */
const firstActionRuns = 10;

/** Whether a recording is a steered one (#948), recorded beside its version's generated one. */
const isSteered = ({ logs }: Recording): boolean =>
	logs.some(({ farmId }) => farmId.endsWith("-steered"));

/**
 * The logs assertion 4 continues: a generated recording's own, and a steered recording's at four
 * cut points, its rows to each quarter, the whole log last, so the boundary falls at four stages of
 * its game (#948). A steered log is about ten times a generated one's length, so a run replays each
 * log's rows from the first action only once (check.ts, #977); assertion 2 replays every row of it.
 */
const listContinued = (recording: Recording): readonly RecordedLog[] =>
	isSteered(recording)
		? recording.logs.flatMap((log) =>
				[1, 2, 3, 4].map((quarter) => ({
					...log,
					rows: log.rows.slice(0, Math.ceil((log.rows.length * quarter) / 4)),
				})),
			)
		: recording.logs;

const registries: readonly (readonly [string, Registry, readonly Recording[]])[] = [
	["the game's registry", registry, recordings],
	["a registry with a version upgrade", twoVersions, [recordLogs(twoVersions, 1, params)]],
];

describe("the rules-version check, against main", () => {
	it("1: every version on main has the content it has there (#1448)", () => {
		const base = requireProvided("baseVersions", inject("baseVersions"));
		if ("error" in base) throw new Error(`The check ${base.error}`);

		expect(listMergedFaults(registry, base.hashes)).toEqual([]);
	});
});

describe.each(registries)("the rules-version check, over %s", (_name, checked, recorded) => {
	const versions = createVersions(checked);
	const all = listVersions(checked);
	const released = all.flatMap(({ contentHash }, i) => (contentHash === null ? [] : [i + 1]));
	/** Every version but the current one has a version upgrade after it. */
	const upgradable = all.slice(0, -1).map((_version, i) => i + 1);

	it("has a recording for each released version, and for no other", () => {
		// A version may have one steered recording beside its generated one (#948).
		const steered = recorded.filter(isSteered).map(({ rulesVersion }) => rulesVersion);
		const generated = recorded.filter((r) => !isSteered(r)).map(({ rulesVersion }) => rulesVersion);
		expect(generated).toEqual(released);
		expect(
			steered.every((version, i) => released.includes(version) && steered.indexOf(version) === i),
		).toBe(true);
		expect(recorded.every(({ logs }) => logs.length > 0)).toBe(true);
	});

	it("1: every released version's content still hashes to its recorded hash", () => {
		expect(listFrozenFaults(checked)).toEqual([]);
	});

	it.each(recorded)(
		"2: version $rulesVersion's logs replay on today's code to each row's hash and the final farm's",
		(recording) => {
			// A test per version, so the time limit holds however many versions there are.
			expect(listReplayFaults(checked, recording)).toEqual([]);
		},
	);

	it.each(upgradable)(
		"3: farms of version %i upgrade to the next and the current version without a throw, within MUST-14's bounds, as plain JSON, keeping shared facts",
		(version) => {
			const sim = versions.getSim(version);
			fc.assert(
				fc.property(farmId, timedActions, fc.nat(), (id, played, pick) => {
					// One farm of each run, often mid-run with work in flight: every farm of a run took
					// over the property timeout at 1,000 runs.
					expect(listUpgradeFaults(checked, version, pickFarm(sim, id, played, pick))).toEqual([]);
				}),
				params,
			);
		},
	);

	it.each(recorded.map((recording) => ({ ...recording, logs: listContinued(recording) })))(
		"4: version $rulesVersion's logs, continued under the current version, end on one farm from the first action or from a base snapshot",
		({ rulesVersion, logs }) => {
			// The property replays each log's old rows from the first action once (#977); here each
			// log, continued, is replayed from the first action through every row too, with its own
			// `firstActionRuns` of the generated continuations.
			const sampled = fc.sample(timedActions, params);
			expect(
				logs.flatMap((log, i) =>
					Array.from({ length: firstActionRuns }, (_run, j) => {
						const played = sampled[(i * firstActionRuns + j) % sampled.length] ?? [];
						return listFirstActionFaults(checked, rulesVersion, log, played);
					}).flat(),
				),
			).toEqual([]);
			fc.assert(
				fc.property(fc.constantFrom(...logs), timedActions, (log, played) => {
					expect(listBoundaryFaults(checked, rulesVersion, log, played)).toEqual([]);
				}),
				params,
			);
		},
	);
});
