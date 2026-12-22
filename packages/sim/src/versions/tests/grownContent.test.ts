// Load under changed content (#938): a version stays open while its content is edited in place
// (ADR-0006, section 2, amended 6 Dec 2026), so a snapshot written under it before the edit lacks
// the facilities and pens added since. Over generated farms of the version's earlier content,
// `replay` gives them the new entries, unbought, and the rows after the snapshot replay to the farm
// played live; and a well-formed farm loads unchanged. Run over the game's registry, with version 2
// as it was before #923, and over the registry with a version upgrade (twoVersions.ts).
import fc from "fast-check";
import { describe, expect, inject, it, vi } from "vitest";

import { v2Content, v3Content } from "../../content/index.js";
import { createSim, stateHash } from "../../index.js";
import type { Content, FarmState } from "../../index.js";
import { farmId, pickFarm, play, timedActions } from "../../state/tests/farms.js";
import type { TimedAction, Transition } from "../../state/tests/farms.js";
import { requireProvided } from "../../state/tests/provided.js";
import { createVersions, listVersions, registry } from "../index.js";
import type { LoggedRow, Registry, VersionedFarm, Versions } from "../index.js";
import { steerFarm } from "./steer.js";
import { twoVersions } from "./twoVersions.js";

const params = requireProvided("fastCheck", inject("fastCheck"));
// #200: the timeout scales with the run count; Vitest resets it after this file.
vi.setConfig({ testTimeout: inject("propertyTimeout") });

/** `content` before its last facilities and pens were added: the first `facilities` and `pens`. */
function keepFirst(content: Content, facilities: number, pens: number): Content {
	const kept = content.facilities.slice(0, facilities);
	const keptPens = content.pens.slice(0, pens);
	const isKept = (id: string): boolean => kept.some((facility) => facility.id === id);
	const isKeptPen = (id: string): boolean => keptPens.some((pen) => pen.id === id);
	return {
		...content,
		facilities: kept,
		pens: keptPens,
		levels: content.levels.map((row) => ({
			...row,
			facilities: row.facilities.filter(isKept),
			pens: row.pens.filter(isKeptPen),
		})),
	};
}

const getCurrentContent = (checked: Registry): Content =>
	listVersions(checked).at(-1)?.content ?? checked.first.content;

const cases: readonly (readonly [string, Registry, Content])[] = [
	// Version 2 before #923: the feed mill and the bakery, and the chicken pen only.
	[
		"the game's registry, version 2 before #923",
		registry,
		keepFirst(getCurrentContent(registry), 2, 1),
	],
	// The tuning before its second feed mill.
	[
		"a registry with a version upgrade",
		twoVersions,
		keepFirst(getCurrentContent(twoVersions), 2, 1),
	],
];

describe.each(cases)("replay under changed content, over %s (#938)", (_name, checked, earlier) => {
	const versions = createVersions(checked);
	const content = getCurrentContent(checked);
	const sim = versions.getSim(versions.current);
	const earlierSim = createSim(earlier);

	it("has content that grew: more facilities or pens than the earlier content", () => {
		const hasGrown =
			content.facilities.length > earlier.facilities.length ||
			content.pens.length > earlier.pens.length;

		expect(hasGrown).toBe(true);
	});

	it("gives a farm written under the earlier content the new facilities and pens, unbought, and replays the rows after it to the farm played live", () => {
		fc.assert(
			fc.property(farmId, timedActions, fc.nat(), timedActions, (id, played, pick, more) => {
				const stale = pickFarm(earlierSim, id, played, pick);
				const filled: FarmState = {
					...stale,
					facilities: [
						...stale.facilities,
						...listUnbought(content.facilities.length - stale.facilities.length),
					],
					pens: [...stale.pens, ...listUnbought(content.pens.length - stale.pens.length)],
				};
				const { live, rows } = continueLive(versions, filled, more);
				// The snapshot as the store keeps it: through JSON (ADR-0003, plain data).
				const state = JSON.parse(JSON.stringify(stale)) as FarmState;
				const snapshot = { seq: 1, rulesVersion: versions.current, state };

				expect(versions.replay(id, [snapshot], []).state).toEqual(filled);
				expect(stateHash(versions.replay(id, [snapshot], rows).state)).toBe(stateHash(live));
			}),
			params,
		);
	});

	it("leaves a well-formed farm of the current content as it is: the same stateHash", () => {
		fc.assert(
			fc.property(farmId, timedActions, fc.nat(), (id, played, pick) => {
				const farm = pickFarm(sim, id, played, pick);
				const snapshot = { seq: 1, rulesVersion: versions.current, state: farm };

				expect(stateHash(versions.replay(id, [snapshot], []).state)).toBe(stateHash(farm));
			}),
			params,
		);
	});
});

// Staging has version 3 rows from before #1127 added the storage steps to that version's content, so
// they were played under the content without them (#1191).
describe("version 3's rows from before its storage steps (#1127, #1191)", () => {
	const earlier: Content = {
		...v3Content,
		silo: v2Content.silo,
		barn: v2Content.barn,
		levels: v3Content.levels.map((row) =>
			Object.fromEntries(Object.entries(row).filter(([key]) => key !== "storageUpgrades")),
		) as unknown as Content["levels"],
	};
	const earlierSim = createSim(earlier);
	const versions = createVersions(registry);

	/**
	 * The rows the store logged for `transitions`, replayed one by one: the farm after each. The farms
	 * are compared whole, not by `stateHash`: it holds as much, and hashing every row of 1,000 runs is
	 * too slow under coverage in `ci / test`.
	 */
	const replayRows = (id: string, transitions: readonly Transition[]): FarmState[] => {
		let farm: VersionedFarm = { state: versions.getSim(3).newFarm(id), rulesVersion: 3 };
		return transitions.map(({ action, at }, i) => {
			farm = versions.applyRow(farm, { seq: i + 1, at, action, rulesVersion: 3 });
			return farm.state;
		});
	};
	const listFarms = (transitions: readonly Transition[]): FarmState[] =>
		transitions.map(({ after }) => after);

	it("were played under the content main held before #1127, by its hash", () => {
		// `stateHash(v3Content)` at 703e14d, the commit before #1127.
		expect(stateHash(earlier)).toBe(
			"bc5fa535a04324f1f487bc69c1b8e191f1c8c96e35f7ca22bcb7e94ba20674a3",
		);
	});

	it("replay under version 3's frozen content to the farm they were played on, row by row", () => {
		fc.assert(
			fc.property(farmId, timedActions, (id, played) => {
				const { transitions } = play(earlierSim, id, played);

				expect(replayRows(id, transitions)).toStrictEqual(listFarms(transitions));
			}),
			params,
		);
	});

	it("replay so for a farm played through everything that content makes", () => {
		const { transitions } = steerFarm(earlierSim, earlier, "steered");

		expect(transitions.length).toBeGreaterThan(0);
		expect(replayRows("steered", transitions)).toStrictEqual(listFarms(transitions));
	});
});

/** `count` unbought entries (none for a count of 0 or below). */
function listUnbought(count: number): null[] {
	return Array.from({ length: Math.max(0, count) }, () => null);
}

/**
 * `played` applied live to `farm` under the current version from seq 2, after a snapshot at seq 1:
 * the farm it ends on, and the rows the store would log for the accepted actions.
 */
function continueLive(
	versions: Versions,
	farm: FarmState,
	played: readonly TimedAction[],
): { live: FarmState; rows: LoggedRow[] } {
	const sim = versions.getSim(versions.current);
	const rows: LoggedRow[] = [];
	let live = farm;
	for (const { action, delay } of played) {
		const at = live.time + delay;
		const result = sim.apply(live, action, at);
		if (!result.ok) continue;

		live = result.state;
		rows.push({ seq: rows.length + 2, at, action, rulesVersion: versions.current });
	}
	return { live, rows };
}
