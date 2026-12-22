import "server-only";

import type { Content, FarmState, Sim } from "@sunny-pastures/sim";
import {
	createVersions,
	type FarmLog,
	type LoggedRow,
	type Registry,
	type VersionedFarm,
	type VersionedSnapshot,
} from "@sunny-pastures/sim/versions";

/**
 * The rules for the rest of the server (ADR-0007, section 2): a Facade over the rules-version
 * registry (ADR-0006, section 2) → the current version's sim, `newFarm` and a versioned `replay`.
 * The registry replaced M3's one sim behind the same interface (#535): the routes still see the
 * current version's `sim` and `rulesVersion`. `newFarm` and `replay` are plain functions, not
 * methods, because the store is handed them on their own (#373).
 */
export interface Rules {
	/** The registry's current version: new actions are accepted, and stamped, under it (ADR-0006). */
	readonly rulesVersion: number;
	/** The current version's sim. */
	readonly sim: Sim;
	/** The current version's content: the Level table and facilities unlocks are read from (#966). */
	readonly content: Content;
	/** A new farm for `farmId` under the current version, seeded from the id (MUST-10.3; D9). */
	readonly newFarm: (farmId: string) => FarmState;
	/**
	 * Replays a farm's log (ADR-0006, section 5): from `snapshot`, filled from its version's content
	 * (#938), or `newFarm` under the first row's version when there is none, then each row at its own `at` under its own `rulesVersion`, with
	 * a version upgrade where the version steps up, then a version upgrade to the current version.
	 * Unadvanced: the farm comes back at the last row's time, or the snapshot's with no row after it
	 * (ADR-0006, section 4: the handler advances it). Rows at or before the snapshot's seq are
	 * skipped.
	 *
	 * Throws, and never skips a row, on: a refused action (a corrupt log or other rules; ADR-0001), a
	 * seq that isn't the one after the snapshot's or the row before it, a row whose version is below
	 * the farm's, and a version this code doesn't know (an instance older than the farm, section 8).
	 * The store treats every throw as a store error, which the handler answers with a 503.
	 */
	readonly replay: (
		farmId: string,
		snapshot: VersionedSnapshot | null,
		rows: readonly LoggedRow[],
	) => FarmState;
	/**
	 * The farm as it was at server time `t` (MUST-16.2; ADR-0006, section 9): `history` replayed as
	 * `replay` does, given a version upgrade to `nextVersion`, or to the current version when no row
	 * follows, then advanced to `t` under it. That is what the player's next load gave them. A farm
	 * with no action by `t` is `newFarm` under that version. Throws as `replay` does.
	 */
	readonly rebuildAt: (farmId: string, history: FarmHistory, t: number) => VersionedFarm;
	/** The invariants a farm breaks, a phrase each (MUST-16.2): the registry's `listFaults`. */
	readonly listFaults: (farm: VersionedFarm) => readonly string[];
	/**
	 * Where a farm's stored log contradicts itself, a phrase each (MUST-16.3): the registry's
	 * `listMismatches`. Never throws, unlike `replay`: a log that doesn't replay is a mismatch.
	 */
	readonly listMismatches: (farmId: string, log: FarmLog) => readonly string[];
}

/** A farm's log up to a time: what `rebuildAt` needs of it. */
interface FarmHistory {
	/** The newest snapshot at or before the last row by that time. */
	readonly snapshot: VersionedSnapshot | null;
	/** The rows after the snapshot, up to that time. */
	readonly rows: readonly LoggedRow[];
	/** The rules version of the first row after that time, or null when there is none. */
	readonly nextVersion: number | null;
}

/** Builds the rules from the registry; the composition root hands in the game's (`registry`). */
export function createRules(registry: Registry): Rules {
	const versions = createVersions(registry);
	const { current } = versions;
	const sim = versions.getSim(current);
	return {
		rulesVersion: current,
		sim,
		content: (registry.later.at(-1) ?? registry.first).content,
		newFarm: (farmId) => sim.newFarm(farmId),
		replay(farmId, snapshot, rows) {
			const replayed = versions.replay(farmId, snapshot === null ? [] : [snapshot], rows);
			// `load` ends at the current version, so the rules only see their own shape (ADR-0006,
			// section 5, step 4).
			return versions.upgradeTo(replayed, current).state;
		},
		rebuildAt(farmId, { snapshot, rows, nextVersion }, t) {
			const rulesVersion = nextVersion ?? current;
			const target = versions.getSim(rulesVersion);
			// `replay` starts an empty log under the current version, which the next row's may be below.
			const isNew = snapshot === null && rows.length === 0;
			const farm = isNew
				? { state: target.newFarm(farmId), rulesVersion }
				: versions.upgradeTo(
						versions.replay(farmId, snapshot === null ? [] : [snapshot], rows),
						rulesVersion,
					);
			return { state: target.advance(farm.state, t), rulesVersion };
		},
		listFaults: (farm) => versions.listFaults(farm),
		listMismatches: (farmId, log) => versions.listMismatches(farmId, log),
	};
}
