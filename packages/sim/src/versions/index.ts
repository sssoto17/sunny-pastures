// The rules versions (ADR-0006): a registry of each version's content and version upgrade, and the
// replay that reads a log across versions. Server-only (ADR-0006, "The client"): the package entry
// (src/index.ts) doesn't export this module, so the client gets only the current content.
// Patterns: Registry (version → content and `upgrade`, section 2), Upcaster chained one version
// at a time (section 6), Event Sourcing replay with a version step (section 5). Rejected: keeping
// old sim builds side by side (section 8) and tolerant reading without a version upgrade (section
// 6).
import {
	sliceContent,
	v2Content,
	v3Content,
	v4Content,
	v5Content,
	v6Content,
	v7Content,
	v8Content,
	v9Content,
	v10Content,
	v11Content,
	v12Content,
	v13Content,
} from "../content/index.js";
import type { Content } from "../content/index.js";
import { listInvariantFaults } from "../invariants/index.js";
import { listExtraPlots } from "../plots/index.js";
import { levelOf } from "../progress/index.js";
import { createSim } from "../sim/index.js";
import type { Sim } from "../sim/index.js";
import type { Action, FarmState } from "../state/index.js";
import { compareLog } from "./compareLog.js";
import type { FarmLog } from "./compareLog.js";

export type { FarmLog } from "./compareLog.js";

/** One rules version's entry in the registry (ADR-0006, section 2). */
export interface RulesVersion {
	readonly content: Content;
	/**
	 * `stateHash(content)`, recorded in the PR that adds the version once its content is settled,
	 * or null until then. The content is frozen once this is set, and once the version is on `main`
	 * whether it is set or not (section 2, #1448): the rules-version check fails on an edit.
	 */
	readonly contentHash: string | null;
}

/** A rules version after the first: it brings farms from the version before it (section 6). */
export interface LaterVersion extends RulesVersion {
	/**
	 * Brings a farm in the previous version's shape to this version's: by default it fills new
	 * plots, facilities, pens and goods from content and changes nothing else. Under ADR-0003's
	 * rules (pure, integer-only, plain JSON) and total: it never throws.
	 */
	readonly upgrade: (farm: FarmState) => FarmState;
	/**
	 * The facts both versions share that `upgrade` changes on purpose (section 6), such as coins
	 * when an excess is converted. The rules-version check holds every other shared fact unchanged.
	 */
	readonly changes: readonly (keyof FarmState)[];
}

/** Every rules version, 1 first: `later[i]` is version i + 2; the highest is the current one. */
export interface Registry {
	readonly first: RulesVersion;
	readonly later: readonly LaterVersion[];
}

/** A farm with the rules version its shape belongs to (the state itself carries none, ADR-0003). */
export interface VersionedFarm {
	readonly state: FarmState;
	readonly rulesVersion: number;
}

/** A stored snapshot: the farm after action `seq`, under the version it was written with. */
export interface VersionedSnapshot extends VersionedFarm {
	readonly seq: number;
}

/** One log row: an action accepted at `at` (ms) as action `seq`, under `rulesVersion`. */
export interface LoggedRow {
	readonly seq: number;
	readonly at: number;
	readonly action: Action;
	readonly rulesVersion: number;
}

/** The registry's versions as rules (ADR-0006, sections 5 and 6). Every throw is a store error. */
export interface Versions {
	/** The highest version: the one new actions are accepted and written under. */
	readonly current: number;
	/** The sim for `version`. Throws for a version the registry doesn't hold (section 8). */
	getSim(version: number): Sim;
	/**
	 * Gives `farm` a version upgrade to `to`, one version at a time (section 6), unadvanced. Returns
	 * the same farm when it is already at `to`. Throws for an unknown version or a `to` below the
	 * farm's: versions only go forward (section 8).
	 */
	upgradeTo(farm: VersionedFarm, to: number): VersionedFarm;
	/**
	 * Applies one row (section 5, steps 2 and 3): a version upgrade first if the row's version is
	 * higher than the farm's, then the action at its `at` under the row's version. Throws for a row
	 * whose version is lower than the farm's or unknown, and for an action the rules refuse.
	 */
	applyRow(farm: VersionedFarm, row: LoggedRow): VersionedFarm;
	/**
	 * The invariants `farm` breaks under its own version's content, a phrase each (MUST-16.2; #878):
	 * the ones one farm can show on its own (`invariants/`). Throws for an unknown version.
	 */
	listFaults(farm: VersionedFarm): readonly string[];
	/**
	 * Where a farm's stored log contradicts itself, a phrase each (MUST-16.3; section 9): replayed
	 * from the first action, it must give every row's answered hash and every snapshot, each under
	 * the version it was written with. None for a log only the game wrote. Never throws: a row that
	 * doesn't replay, or is under a version the registry doesn't hold, is a mismatch.
	 */
	listMismatches(farmId: string, log: FarmLog): readonly string[];
	/**
	 * Replays a farm's log (section 5, steps 1 to 3): from the newest snapshot, the higher version
	 * winning at one seq, or else `newFarm(farmId)` under the first row's version (the current one if
	 * there is no row), then every row after it in seq order. Rows at or before the snapshot's seq
	 * are skipped. A snapshot is first filled from its own version's content (`fillFromContent`), so
	 * one written while that version was open, before its content grew, gets the new entries
	 * unbought (#938); a well-formed snapshot is unchanged. Ends at the last row, unadvanced and
	 * under its version; `load` then gives it a version upgrade to `current` (step 4). Throws as
	 * `applyRow` does, and on a gap in the seqs.
	 */
	replay(
		farmId: string,
		snapshots: readonly VersionedSnapshot[],
		rows: readonly LoggedRow[],
	): VersionedFarm;
}

/**
 * The game's registry. Version 1 is the slice content, released for playtest 1, whose staging farms
 * persist (#856). Version 2 adds corn, cows, the dairy and the pen upgrades, released before a
 * staging farm acted under it (#926). Version 3 adds strawberries and strawberry cake (#861).
 * Version 4 turns on the add-on switches (#1144). Staging farms have played both, so both are
 * released (#1191). Each released version's hash is recorded here, and its logs by the recording
 * script (`.github/scripts/record-rules-version.mjs`).
 * Version 5 makes wheat quick at Level 1, and version 6 the feed mill's first job (#1439), both
 * released before the testers' farms play them. Version 7 gives the cow pen its upgrades (#1502),
 * version 8 lets the wheat of Level 1 ripen together (#1514), version 9 puts Level 2 at 8 XP (#1526),
 * version 10 makes the trough steps larger (#1527), version 11 spreads the unlocks over 15 Levels
 * (#1533), version 12 starts the cow pen with one cow (#1553), and version 13 lets a pen's collect
 * take what the barn has room for (#1566), all released the same way. Versions 12 and 13 need no
 * change to a farm: a pen's cows count as its first cow and the steps bought, and its products wait
 * as they did. The next tuning adds version 14: a released version's content is never edited
 * (ADR-0006, section 2).
 */
export const registry: Registry = {
	first: {
		content: sliceContent,
		contentHash: "4977eba6b592efb20578f0f9286925883f874b7bde3e5de241e4649dd5ffcaef",
	},
	later: [
		{
			content: v2Content,
			contentHash: "c65f0f3cd0c0589750d21ea7db308b3013ff036344b90194652ed12568fcdf9e",
			upgrade: fillFromContent(v2Content),
			changes: [],
		},
		{
			content: v3Content,
			contentHash: "2ce9520e5b49a67ecd296c638d7942c8bc8b783696f1624cf59d1abdd9495a36",
			upgrade: fillFromContent(v3Content),
			changes: [],
		},
		{
			content: v4Content,
			contentHash: "bc1856a6b985068a8b3d402bb4459c8be163ff7b82d485c801cf1c0a872fd518",
			upgrade: switchAddOnsOn(v4Content),
			changes: ["facilities"],
		},
		{
			content: v5Content,
			contentHash: "afc69a6a6226126b9fbe3f36f5c024d88f2f0f46c7e5a6f13fe1ace888fddfd1",
			upgrade: fillFromContent(v5Content),
			changes: [],
		},
		{
			content: v6Content,
			contentHash: "9ebedea8445f0682dc0445b6005d4a37cd844daf2605cdca3856342678d449fe",
			upgrade: fillFromContent(v6Content),
			changes: [],
		},
		{
			content: v7Content,
			contentHash: "7b4c42fddfa22cffce59c5ac86de25ab633ee7c1aafd2bc5d333a8125259e50b",
			upgrade: fillFromContent(v7Content),
			changes: [],
		},
		{
			content: v8Content,
			contentHash: "ebcc16a14abc835cea6dfb421cde689b4f96065c2f546800d5b3eb849f1d905d",
			upgrade: fillFromContent(v8Content),
			changes: [],
		},
		{
			content: v9Content,
			contentHash: "690cceb5c0d4ab425e05bca6e12117e38ae5c5a01a72bbf409843bfc01bb1e7b",
			upgrade: payPassedLevels(v8Content, v9Content),
			changes: ["coins"],
		},
		{
			content: v10Content,
			contentHash: "bd6d6956a1e0c339139564f120338c1053324f63fd2dfbfe23ac25a5c7af75a6",
			upgrade: enlargeTroughs(v9Content, v10Content),
			changes: ["pens"],
		},
		{
			content: v11Content,
			contentHash: "7b7650fc5d58b12fedbd5bd4ff9e167d1fc294ca5a3700deb0344fc38d4d5568",
			upgrade: spreadLevels(v10Content, v11Content, [1, 2, 5, 11, 15]),
			changes: ["xp", "coins", "plots"],
		},
		{
			content: v12Content,
			contentHash: "3dac79dd0c1adcb85a01e353ae529ba5b1aaca0c0505aa84a5be144ff91bc384",
			upgrade: fillFromContent(v12Content),
			changes: [],
		},
		{
			content: v13Content,
			contentHash: "0f60ecaa24a65ace214b717a1f38a8088dc0f1c4d1b96f5134244e5edb813a7d",
			upgrade: fillFromContent(v13Content),
			changes: [],
		},
	],
};

/**
 * The default version upgrade into `content` (section 6): a farm gets the start plots it lacks,
 * empty, and an unbought entry for each facility and pen content added after its own. Nothing else
 * changes, so the version that uses it declares no `changes`. Total: it never throws. Entries
 * match by position, so content adds facilities and pens only at the end of its lists; `replay`
 * relies on that too when it fills a snapshot written before an open version's content grew (#938).
 */
export function fillFromContent(content: Content): (farm: FarmState) => FarmState {
	return (farm) => ({
		...farm,
		plots: fillTo(farm.plots, content.start.plots, { status: "empty" }),
		facilities: fillTo(farm.facilities, content.facilities.length, null),
		pens: fillTo(farm.pens, content.pens.length, null),
	});
}

/**
 * Version 4's upgrade (#1144): the default fill, then each bought facility's add-ons switched on as
 * they stood (before version 4 a bought add-on was always on), and a Loop set to loop the recipe it
 * restarted, the last one. It changes `facilities` on purpose, so version 4 declares it. Total.
 */
export function switchAddOnsOn(content: Content): (farm: FarmState) => FarmState {
	const fill = fillFromContent(content);
	return (farm) => {
		const filled = fill(farm);
		const facilities = filled.facilities.map((owned) =>
			owned === null
				? null
				: {
						...owned,
						enabled: { ...owned.addOns },
						...(owned.addOns.loop && owned.lastRecipe !== null
							? { loopRecipe: owned.lastRecipe }
							: {}),
					},
		);
		return { ...filled, facilities };
	};
}

/**
 * Version 9's upgrade (#1526): the default fill, then the level-up coins of each Level that `to` puts
 * at or below the farm's XP and `from` had above it, since `gainXp` pays only as XP rises. It changes
 * `coins` on purpose, so version 9 declares it. Total.
 */
export function payPassedLevels(from: Content, to: Content): (farm: FarmState) => FarmState {
	const fill = fillFromContent(to);
	return (farm) => {
		const passed = to.levels.slice(levelOf(farm.xp, from), levelOf(farm.xp, to));
		return { ...fill(farm), coins: passed.reduce((sum, { coins }) => sum + coins, farm.coins) };
	};
}

/**
 * Version 10's upgrade (#1527): the default fill, then each upgraded trough at the capacity `to`
 * gives the step it was bought at, so a farm keeps what it paid for. It changes `pens` on purpose,
 * so version 10 declares it. Total: a capacity that is no step of `from` stays.
 */
export function enlargeTroughs(from: Content, to: Content): (farm: FarmState) => FarmState {
	const fill = fillFromContent(to);
	return (farm) => {
		const filled = fill(farm);
		const pens = filled.pens.map((owned, i) => {
			const steps = from.pens[i]?.upgrades?.trough ?? [];
			const step = steps.findIndex(({ capacity }) => capacity === owned?.troughCapacity);
			const troughCapacity = to.pens[i]?.upgrades?.trough[step]?.capacity;
			return owned === null || troughCapacity === undefined ? owned : { ...owned, troughCapacity };
		});
		return { ...filled, pens };
	};
}

/**
 * Version 11's upgrade (#1533): the default fill, then a farm at Level i + 1 of `from` moves to at
 * least Level `levels[i]` of `to`, the first that unlocks every crop, building, pen, add-on and tier
 * the farm could use. Only a pen or storage step it hasn't bought can wait for a later Level again.
 * It pays the level-up coins of the Levels passed, as version 9's does. `to` unlocks no plots, so an
 * extra plot, which only a request to the API could buy, is sold back at its price, with the seed of
 * the crop on it. It changes `xp`, `coins` and `plots` on purpose, so version 11 declares them. Total.
 */
export function spreadLevels(
	from: Content,
	to: Content,
	levels: readonly number[],
): (farm: FarmState) => FarmState {
	const fill = fillFromContent(to);
	const extraPlots = listExtraPlots(from);
	const { plots: kept } = to.start;
	return (farm) => {
		const level = levelOf(farm.xp, from);
		const lowest = to.levels[(levels[level - 1] ?? 1) - 1]?.xp ?? 0;
		const xp = Math.max(farm.xp, lowest);
		const passed = to.levels.slice(level, levelOf(xp, to));
		const refunds = farm.plots.slice(kept).map((plot, i) => {
			const seedPrice = plot.status === "empty" ? 0 : (to.crops[plot.crop]?.seedPrice ?? 0);
			return (extraPlots[i]?.price ?? 0) + seedPrice;
		});
		const coins = [...passed.map((row) => row.coins), ...refunds].reduce(
			(sum, paid) => sum + paid,
			farm.coins,
		);
		const filled = fill(farm);
		return { ...filled, xp, coins, plots: filled.plots.slice(0, kept) };
	};
}

export function createVersions(registry: Registry): Versions {
	const { later } = registry;
	const entries = listVersions(registry).map(({ content }) => ({
		content,
		sim: createSim(content),
		fill: fillFromContent(content),
	}));
	const current = entries.length;

	/** The version's content, sim and fill. Throws the store error for a version unknown here (section 8). */
	function getEntry(version: number): (typeof entries)[number] {
		const entry = Number.isSafeInteger(version) ? entries[version - 1] : undefined;
		if (entry === undefined) {
			// An instance older than the farm's version (a deploy's overlap) answers 503 (section 8).
			throw new Error(
				`Replay error: rules version ${String(version)} is unknown here, which knows 1 to ${String(current)}.`,
			);
		}

		return entry;
	}

	function getSim(version: number): Sim {
		return getEntry(version).sim;
	}

	/** Throws the store error for a version this code doesn't know (section 8). */
	function assertKnown(version: number): void {
		getEntry(version);
	}

	function upgradeTo(farm: VersionedFarm, to: number): VersionedFarm {
		assertKnown(farm.rulesVersion);
		assertKnown(to);
		if (to < farm.rulesVersion) {
			throw new Error(
				`Replay error: a farm at rules version ${String(farm.rulesVersion)} can't go back to version ${String(to)}.`,
			);
		}

		// later[i] is version i + 2, so the steps from version v up to `to` are later[v - 1 .. to - 2].
		const steps = later.slice(farm.rulesVersion - 1, to - 1);
		const state = steps.reduce((upgraded, { upgrade }) => upgrade(upgraded), farm.state);
		return { state, rulesVersion: to };
	}

	function applyRow(
		farm: VersionedFarm,
		{ seq, at, action, rulesVersion }: LoggedRow,
	): VersionedFarm {
		if (rulesVersion < farm.rulesVersion) {
			// Versions never decrease along a log, so a step back is a corrupt log (section 5, step 3).
			throw new Error(
				`Replay error: seq ${String(seq)} has rules version ${String(rulesVersion)}, below the farm's ${String(farm.rulesVersion)}.`,
			);
		}

		const { state } = upgradeTo(farm, rulesVersion);
		const result = getSim(rulesVersion).apply(state, action, at);
		if (!result.ok) {
			throw new Error(
				`Replay error: the rules refused the logged action at seq ${String(seq)}. ${result.reason}`,
			);
		}

		return { state: result.state, rulesVersion };
	}

	const versions: Versions = {
		current,
		getSim,
		upgradeTo,
		applyRow,
		listMismatches: (farmId, log) => compareLog(versions, farmId, log),
		listFaults: ({ state, rulesVersion }) =>
			listInvariantFaults(state, getEntry(rulesVersion).content),
		replay(farmId, snapshots, rows) {
			const snapshot = findNewest(snapshots);
			const fromSeq = snapshot?.seq ?? 0;
			const after = rows.filter((row) => row.seq > fromSeq);
			let farm: VersionedFarm;
			if (snapshot === null) {
				const rulesVersion = after[0]?.rulesVersion ?? current;
				farm = { state: getSim(rulesVersion).newFarm(farmId), rulesVersion };
			} else {
				// An open version's content is edited in place (section 2, amended 6 Dec 2026), so a
				// snapshot written under it may lack the facilities and pens added since (#938). Total,
				// and a no-op on a well-formed farm, so a released version's snapshots are unchanged.
				const { fill } = getEntry(snapshot.rulesVersion);
				farm = { state: fill(snapshot.state), rulesVersion: snapshot.rulesVersion };
			}

			for (const [i, row] of after.entries()) {
				const expected = fromSeq + i + 1;
				if (row.seq !== expected) {
					// A gap is a lost action and a step back a reordered log: either replays into another farm.
					throw new Error(
						`Replay error: the log has seq ${String(row.seq)} where seq ${String(expected)} belongs.`,
					);
				}

				farm = applyRow(farm, row);
			}
			return farm;
		},
	};
	return versions;
}

/** Every version's entry, version 1 first: entry i is version i + 1. */
export function listVersions({ first, later }: Registry): readonly RulesVersion[] {
	return [first, ...later];
}

/** The newest snapshot: the highest seq, and at one seq the higher version (section 5, step 1). */
function findNewest(snapshots: readonly VersionedSnapshot[]): VersionedSnapshot | null {
	let newest: VersionedSnapshot | null = null;
	for (const snapshot of snapshots) {
		const isNewer =
			newest === null ||
			snapshot.seq > newest.seq ||
			(snapshot.seq === newest.seq && snapshot.rulesVersion > newest.rulesVersion);
		if (isNewer) newest = snapshot;
	}
	return newest;
}

/** `list` with `entry` added until it is `length` long; a longer list keeps every entry. */
function fillTo<T>(list: readonly T[], length: number, entry: T): readonly T[] {
	return [...list, ...Array.from({ length: Math.max(0, length - list.length) }, () => entry)];
}
