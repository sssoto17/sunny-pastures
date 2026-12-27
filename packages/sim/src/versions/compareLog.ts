// The audit's comparison of a farm's log with what was stored beside it (MUST-16.3; ADR-0006,
// section 9): Event Sourcing replay with a hash comparison per row, as tamper evidence. Kept out of
// `index.ts`, which holds the replay the game loop runs on: that one throws at the first bad row,
// and this one reports what it finds. Rejected: comparing only the snapshots, which misses the rows
// after the newest one and every farm under 100 actions.
import { stateHash } from "../hash/index.js";
import type { LoggedRow, VersionedFarm, VersionedSnapshot, Versions } from "./index.js";

/** A log row with what its player was answered. */
export interface AnsweredRow extends LoggedRow {
	/** The state hash in the row's stored answer, or null when the answer holds none. */
	readonly answerHash: string | null;
}

/** A stored snapshot with its time: the time of the action at its seq. */
export interface TimedSnapshot extends VersionedSnapshot {
	readonly at: number;
}

/** Everything stored for one farm: every row in seq order, and every snapshot. */
export interface FarmLog {
	readonly rows: readonly AnsweredRow[];
	readonly snapshots: readonly TimedSnapshot[];
}

/**
 * Where `log` contradicts itself, a phrase each; none for a log only the game wrote. Replays it
 * from the first action, each row under its own version, and compares the farm after each row with
 * the row's answer and with the snapshots at its seq. One edit makes every later farm differ too,
 * so answers and snapshots are each reported once, with the first that differs. Never throws: the
 * rows may hold anything, so a row that can't be applied is a finding, and ends the replay.
 */
export function compareLog(
	versions: Pick<Versions, "getSim" | "upgradeTo" | "applyRow" | "replay">,
	farmId: string,
	{ rows, snapshots }: FarmLog,
): readonly string[] {
	const { farms, stop } = replayRows(versions, farmId, rows);
	const answers = farms
		.filter(({ row, hash }) => hash !== row.answerHash)
		.map(({ row }) => `seq ${String(row.seq)}`);
	const stored = snapshots.filter((snapshot) => {
		const after = farms[snapshot.seq - 1];
		return after !== undefined && !isSnapshotOf(versions, farmId, snapshot, after);
	});
	// By the rows themselves, not a range: `replay` would start a farm from a snapshot at seq 0.
	const logged = new Set(rows.map(({ seq }) => seq));
	const orphans = snapshots.filter(({ seq }) => !logged.has(seq));
	return [
		...(stop === null ? [] : [stop]),
		...summarise("answers that differ from the log", answers, rows.length),
		...summarise("snapshots that differ from the log", stored.map(nameSnapshot), snapshots.length),
		...summarise(
			"snapshots of an action the log doesn't have",
			orphans.map(nameSnapshot),
			snapshots.length,
		),
	];
}

/** A row that replays: the farm after it, that farm's hash, and the version of the row after it. */
interface Replayed {
	readonly row: AnsweredRow;
	readonly farm: VersionedFarm;
	readonly hash: string;
	readonly nextVersion: number | null;
}

/** Every row up to the first that doesn't replay (`farms[i]` is seq i + 1), and why that one didn't. */
function replayRows(
	versions: Pick<Versions, "getSim" | "applyRow">,
	farmId: string,
	rows: readonly AnsweredRow[],
): { readonly farms: readonly Replayed[]; readonly stop: string | null } {
	const farms: Replayed[] = [];
	for (const [i, row] of rows.entries()) {
		try {
			const before = farms.at(-1)?.farm ?? startFarm(versions, farmId, row);
			const farm = applyNext(versions, before, row, i + 1);
			const nextVersion = rows[i + 1]?.rulesVersion ?? null;
			farms.push({ row, farm, hash: stateHash(farm.state), nextVersion });
		} catch (error) {
			const stop = `the log doesn't replay past seq ${String(i)}: ${readMessage(error)}`;
			return { farms, stop };
		}
	}
	return { farms, stop: null };
}

/** The farm before its first action, under that action's version (section 5, step 1). */
function startFarm(
	versions: Pick<Versions, "getSim">,
	farmId: string,
	{ rulesVersion }: AnsweredRow,
): VersionedFarm {
	return { state: versions.getSim(rulesVersion).newFarm(farmId), rulesVersion };
}

function applyNext(
	versions: Pick<Versions, "applyRow">,
	farm: VersionedFarm,
	row: AnsweredRow,
	expected: number,
): VersionedFarm {
	if (row.seq !== expected) {
		throw new Error(`seq ${String(row.seq)} is where seq ${String(expected)} belongs.`);
	}

	return versions.applyRow(farm, row);
}

/**
 * Whether the game can have written `snapshot` after `row`: at the row's time, under its version
 * or, for a base snapshot, the next row's (section 3), and holding `farm` under that version. It is
 * read as `replay` reads it, so one written before its open version's content grew still matches
 * (#938). A state that isn't a farm doesn't.
 */
function isSnapshotOf(
	versions: Pick<Versions, "upgradeTo" | "replay">,
	farmId: string,
	snapshot: TimedSnapshot,
	{ row, farm, nextVersion }: Replayed,
): boolean {
	const { at, rulesVersion } = snapshot;
	if (at !== row.at) return false;

	if (rulesVersion !== row.rulesVersion && rulesVersion !== nextVersion) return false;

	try {
		const expected = versions.upgradeTo(farm, rulesVersion);
		const held = versions.replay(farmId, [snapshot], []);
		return stateHash(held.state) === stateHash(expected.state);
	} catch {
		return false;
	}
}

function nameSnapshot({ seq, rulesVersion }: TimedSnapshot): string {
	return `seq ${String(seq)} under rules version ${String(rulesVersion)}`;
}

/** One phrase for all of `found`, naming the first, or none when nothing was found. */
function summarise(what: string, found: readonly string[], total: number): string[] {
	const [first] = found;
	if (first === undefined) return [];

	return [`${what}: ${String(found.length)} of ${String(total)}, the first at ${first}`];
}

function readMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
