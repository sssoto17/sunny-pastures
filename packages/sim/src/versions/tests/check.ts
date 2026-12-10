// The rules-version check's assertions (ADR-0006, section 10), each as a list of faults, so the
// check (rulesVersionCheck.test.ts) expects none and check.test.ts shows each one finds its fault.
import { stateHash, troughCapacityOf } from "../../index.js";
import type { Content, FarmState } from "../../index.js";
import { assertSafeIntegers } from "../../state/index.js";
import type { TimedAction } from "../../state/tests/farms.js";
import { createVersions, listVersions } from "../index.js";
import type { LoggedRow, Registry, VersionedFarm, Versions } from "../index.js";
import type { RecordedLog, Recording } from "./record.js";

/**
 * Assertion 1, frozen content: every released version's content hashes to its recorded hash, and
 * only a prefix of the versions is released (content after an unreleased version can't be frozen).
 */
export function listFrozenFaults(registry: Registry): string[] {
	const all = listVersions(registry);
	return all.flatMap(({ content, contentHash }, i) => {
		const version = String(i + 1);
		if (contentHash === null) return [];

		const faults: string[] = [];
		if (stateHash(content) !== contentHash) {
			faults.push(`version ${version}'s content no longer hashes to its recorded hash`);
		}
		if (all[i - 1]?.contentHash === null) {
			faults.push(`version ${version} is released after an unreleased version`);
		}
		return faults;
	});
}

/**
 * Assertion 2, old logs replay: each recorded log replays on today's code to every row's hash,
 * and `replay` ends on the last row's farm, which advanced offline to `to` hashes to the log's.
 */
export function listReplayFaults(registry: Registry, { rulesVersion, logs }: Recording): string[] {
	const versions = createVersions(registry);
	return logs.flatMap((log) => {
		const faults: string[] = [];
		try {
			let farm: VersionedFarm = {
				state: versions.getSim(rulesVersion).newFarm(log.farmId),
				rulesVersion,
			};
			for (const row of log.rows) {
				farm = versions.applyRow(farm, { ...row, rulesVersion });
				if (stateHash(farm.state) !== row.hash) {
					faults.push(`${log.farmId}: seq ${String(row.seq)} replays to another farm`);
				}
			}
			const replayed = versions.replay(log.farmId, [], listRows(log, rulesVersion));
			const offline = versions.getSim(rulesVersion).advance(replayed.state, log.to);
			if (stateHash(offline) !== log.hash) {
				faults.push(`${log.farmId}: the farm after its last row replays to another farm`);
			}
		} catch (error) {
			faults.push(`${log.farmId}: ${readMessage(error)}`);
		}
		return faults;
	});
}

/**
 * Assertion 3, version upgrades are total and keep the farm: `farm`, of `rulesVersion`, upgraded
 * to the next version and to the current one, doesn't throw, holds MUST-14's bounds under the
 * target's content, survives a JSON round trip and keeps every shared fact no version declares.
 */
export function listUpgradeFaults(
	registry: Registry,
	rulesVersion: number,
	farm: FarmState,
): string[] {
	const versions = createVersions(registry);
	const targets = [...new Set([rulesVersion + 1, versions.current])];
	return targets.flatMap((to) => {
		const label = `${String(rulesVersion)} → ${String(to)}`;
		let upgraded: FarmState;
		try {
			upgraded = versions.upgradeTo({ state: farm, rulesVersion }, to).state;
		} catch (error) {
			return [`${label} throws: ${readMessage(error)}`];
		}

		const target = listVersions(registry)[to - 1];
		if (target === undefined) return [`${label}: the registry has no version ${String(to)}`];

		const declared = new Set(
			registry.later.slice(rulesVersion - 1, to - 1).flatMap(({ changes }) => changes),
		);
		return [
			...listInvariantFaults(upgraded, target.content),
			...(isPlainJson(upgraded) ? [] : ["it doesn't survive a JSON round trip"]),
			...listChangedFacts(farm, upgraded, declared),
		].map((fault) => `${label}: ${fault}`);
	});
}

/**
 * Assertion 4, across the boundary: `log` (of `rulesVersion`), given its version upgrade to the
 * current version and continued with `played` under it, ends on the same farm replayed from its
 * first action as from a base snapshot written at the boundary, beside the old version's snapshot.
 *
 * The old rows are replayed from the first action once per log (`replayOnce`), and each call
 * replays on from that farm, under the old version, so `replay` gives the version upgrade at the
 * first continued row as it does in a replay from the first action (#977). Each call replaying
 * every old row again cost a steered log's property its time limit on `main` (#948, #977);
 * `listFirstActionFaults` checks that the two replays end on one farm.
 */
export function listBoundaryFaults(
	registry: Registry,
	rulesVersion: number,
	log: RecordedLog,
	played: readonly TimedAction[],
): string[] {
	const { versions, last, base, seq, rows, farm, load } = crossBoundary(
		registry,
		rulesVersion,
		log,
		played,
	);
	const fromBoundary = load(versions.replay(log.farmId, [{ seq, ...last }], rows));
	const snapshots = [
		{ seq, ...last },
		// The base snapshot as the store keeps it: through JSON (ADR-0003, plain data).
		{
			seq,
			rulesVersion: versions.current,
			state: JSON.parse(JSON.stringify(base.state)) as FarmState,
		},
	];
	const fromBase = load(versions.replay(log.farmId, snapshots, rows));
	return [
		...(fromBoundary === stateHash(farm)
			? []
			: [
					`${log.farmId}: the replay from the old version's farm at the boundary ends on another farm`,
				]),
		...(fromBase === fromBoundary
			? []
			: [`${log.farmId}: the replay from the base snapshot ends on another farm`]),
	];
}

/**
 * Assertion 4's replay from the first action, row by row (#977): `log`, continued with `played`
 * as in `listBoundaryFaults`, replayed from `newFarm` through every row ends on the farm that
 * the old rows' replay, replayed on from the boundary, ends on. The check runs it once per log.
 */
export function listFirstActionFaults(
	registry: Registry,
	rulesVersion: number,
	log: RecordedLog,
	played: readonly TimedAction[],
): string[] {
	const { versions, last, seq, rows, farm, load } = crossBoundary(
		registry,
		rulesVersion,
		log,
		played,
	);
	const everyRow = load(versions.replay(log.farmId, [], rows));
	const fromBoundary = load(versions.replay(log.farmId, [{ seq, ...last }], rows));
	return everyRow === stateHash(farm) && fromBoundary === everyRow
		? []
		: [`${log.farmId}: the replay from the first action ends on another farm`];
}

/** `log`'s old rows, its farm after them, and `played` continued under the current version. */
function crossBoundary(
	registry: Registry,
	rulesVersion: number,
	log: RecordedLog,
	played: readonly TimedAction[],
): {
	versions: Versions;
	/** The farm after the old rows, replayed from the first action once per log. */
	last: VersionedFarm;
	/** `last` given its version upgrade to the current version: the continued farm's start. */
	base: VersionedFarm;
	/** The old rows' count: the boundary's seq. */
	seq: number;
	/** The old rows, then the continued ones under the current version. */
	rows: readonly LoggedRow[];
	/** The continued farm, played directly rather than replayed. */
	farm: FarmState;
	/** A replayed farm's hash once it is given its version upgrade to the current version. */
	load: (from: VersionedFarm) => string;
} {
	const versions = createVersions(registry);
	const { current } = versions;
	const old = listRows(log, rulesVersion);
	const last = replayOnce(registry, log, () => versions.replay(log.farmId, [], old));
	const base = versions.upgradeTo(last, current);
	const continued: LoggedRow[] = [];
	let farm = base.state;
	for (const { action, delay } of played) {
		const at = farm.time + delay;
		const result = versions.getSim(current).apply(farm, action, at);
		if (!result.ok) continue;

		farm = result.state;
		continued.push({ seq: old.length + continued.length + 1, at, action, rulesVersion: current });
	}

	return {
		versions,
		last,
		base,
		seq: old.length,
		rows: [...old, ...continued],
		farm,
		load: (from) => stateHash(versions.upgradeTo(from, current).state),
	};
}

/** MUST-14.4's bounds for a farm of any content, and the state's shape that content fixes. */
export function listInvariantFaults(farm: FarmState, content: Content): string[] {
	const faults: string[] = [];
	try {
		assertSafeIntegers(farm);
	} catch (error) {
		faults.push(readMessage(error));
	}
	const sum = (pick: (row: Content["levels"][number]) => number): number =>
		content.levels.reduce((total, row) => total + pick(row), 0);
	if (farm.coins < 0 || farm.xp < 0) faults.push("coins or XP below 0");
	for (const [name, goods, capacity] of [
		["silo", farm.silo, content.silo.capacity],
		["barn", farm.barn, content.barn.capacity],
	] as const) {
		const counts = Object.values(goods);
		if (counts.some((count) => count <= 0)) faults.push(`the ${name} keeps a count of 0 or less`);
		if (counts.reduce((total, count) => total + count, 0) > capacity) {
			faults.push(`the ${name} holds more than its capacity`);
		}
	}
	if (farm.plots.length > content.start.plots + sum((row) => row.plots)) {
		faults.push("more plots than content allows");
	}
	if (farm.board.length > sum((row) => row.orderSlots)) {
		faults.push("more order slots than content gives");
	}
	if (farm.facilities.length !== content.facilities.length) {
		faults.push("a facility entry per content facility");
	}
	if (farm.pens.length !== content.pens.length) faults.push("a pen entry per content pen");
	farm.facilities.forEach((owned, i) => {
		const facility = content.facilities[i];
		if (owned === null || facility === undefined) return;

		const slots = owned.tier === 1 ? facility.slots : facility.tiers[owned.tier - 2]?.slots;
		if (slots === undefined || owned.jobs.length > slots) {
			faults.push(`facility ${String(i)}'s queue is over its tier's slots`);
		}
	});
	farm.pens.forEach((owned, i) => {
		const pen = content.pens[i];
		if (owned === null || pen === undefined) return;

		// A pen's upgrades (#862) raise its trough to one of their capacities and add one animal a
		// step, so the bounds are the pen's own, read as the rules read them (`troughCapacityOf`).
		const capacity = troughCapacityOf(owned, pen);
		const capacities = [pen.troughCapacity, ...(pen.upgrades?.trough ?? []).map((s) => s.capacity)];
		const maxAnimals = pen.animals + (pen.upgrades?.animals.length ?? 0);
		const isBounded =
			capacities.includes(capacity) &&
			owned.trough >= 0 &&
			owned.trough <= capacity &&
			owned.products >= 0 &&
			owned.animals.length >= pen.animals &&
			owned.animals.length <= maxAnimals;
		if (!isBounded) {
			faults.push(`pen ${String(i)} is out of its bounds`);
		}
	});
	return faults;
}

/** The facts of `before` that `after` changed, other than the `declared` ones (section 6). */
function listChangedFacts(
	before: FarmState,
	after: FarmState,
	declared: ReadonlySet<keyof FarmState>,
): string[] {
	const keys = Object.keys(before) as (keyof FarmState)[];
	return keys.flatMap((key) => {
		if (declared.has(key)) return [];

		const was = before[key];
		const now = after[key];
		// A list keeps its entries and may gain new ones from content (new plots, facilities, pens).
		const kept = Array.isArray(was) && Array.isArray(now) ? now.slice(0, was.length) : now;
		return isSame(kept, was) ? [] : [`it changed the shared fact ${key}`];
	});
}

/** Whether `farm` comes back from a JSON round trip as the same farm (ADR-0003, section 9). */
function isPlainJson(farm: FarmState): boolean {
	return isSame(JSON.parse(JSON.stringify(farm)), farm);
}

/** Whether two values are the same plain JSON data; a value that isn't plain JSON is never. */
function isSame(a: unknown, b: unknown): boolean {
	try {
		return stateHash(a) === stateHash(b);
	} catch {
		// stateHash refuses what isn't plain JSON data, such as undefined or NaN (MUST-10.5).
		return false;
	}
}

/** Each registry's recorded logs replayed once: the property replays one log every run (#948). */
const replayed = new WeakMap<Registry, WeakMap<RecordedLog, VersionedFarm>>();

/** `replay()`'s farm for `log` under `registry`, computed the first time only: replay is pure. */
function replayOnce(
	registry: Registry,
	log: RecordedLog,
	replay: () => VersionedFarm,
): VersionedFarm {
	const logs = replayed.get(registry) ?? new WeakMap<RecordedLog, VersionedFarm>();
	replayed.set(registry, logs);
	const farm = logs.get(log) ?? replay();
	logs.set(log, farm);
	return farm;
}

function listRows(log: RecordedLog, rulesVersion: number): LoggedRow[] {
	return log.rows.map(({ seq, at, action }) => ({ seq, at, action, rulesVersion }));
}

function readMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
