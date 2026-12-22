import "server-only";

import { and, asc, desc, eq, gt, lte, sql } from "drizzle-orm";

import type { Action, FarmState } from "@sunny-pastures/sim";

import type { Answer, BatchReport } from "@/contract";
import type { Db } from "@/server/db";

import {
	actions,
	latencySamples,
	players,
	reconciliationReports,
	snapshots,
	unlockEvents,
} from "./schema";

/**
 * The game store (ADR-0001, "Store interface"): B100, an append-only action log per farm plus a
 * snapshot every 100th action, over the Drizzle client (ADR-0007, section 5, Q9). It persists and
 * never runs the rules: `newFarm` and `replay` are handed in (`StoreDeps`). Patterns: Repository
 * (SQL stays behind `GameStore`), Event Sourcing with Snapshots, Optimistic Offline Lock (the log
 * row for `expectedSeq + 1` is written once, and only after its predecessor) and Idempotent
 * Receiver (the first answer is stored with its key, in the row that claims the seq).
 */
export interface GameStore {
	/**
	 * The farm after its last accepted action, not advanced past it, under the current rules
	 * version: the newest snapshot (the higher version at one seq), then `replay` of the rows after
	 * it, each with its own rules version (ADR-0006, section 5). A farm with no snapshot and no row
	 * is `newFarm` at seq 0. Never writes (MUST-11.5). Throws a store error if the first row after
	 * the snapshot isn't at the snapshot's seq + 1 (seq 1 with no snapshot), and throws if `replay`
	 * throws (a refused or out-of-order row, or a rules version this code doesn't know: a 503).
	 */
	readonly load: (playerId: string) => Promise<FarmRecord>;
	/** The answer stored with `idempotencyKey` on this farm, or `null` if no commit used the key. */
	readonly processed: (playerId: string, idempotencyKey: string) => Promise<Answer | null>;
	/**
	 * Appends the action as seq `expectedSeq + 1` in one transaction (MUST-13.7), only while the
	 * farm is still at `expectedSeq`, and writes `next` as a snapshot when that seq is a multiple of
	 * 100. The row is stamped with the store's rules version. When it is the farm's first action
	 * under that version, the same transaction writes the base snapshot: the farm at `expectedSeq`
	 * after its version upgrade, as `load` gives it (ADR-0006, section 3). Throws a store error, and
	 * writes nothing, when the farm's latest row has a higher version: versions only go forward
	 * (section 8). A key the farm already used gives `duplicate` with its first answer and writes
	 * nothing (MUST-13.2); a farm no longer at `expectedSeq` gives `conflict` and writes nothing
	 * (MUST-13.3). `conflict` means this call wrote nothing, not that the key is unused: a commit
	 * with the same key may still be in flight, so retry with the same key, which then finds it as
	 * `duplicate`. A farm that already has `actionsPerSecond` actions in the second up to `at` gives
	 * `rateLimited` and writes nothing (T7; #871); a key it already used still gives `duplicate`.
	 * Throws a `RangeError` when `expectedSeq` isn't a non-negative safe integer, and throws when the
	 * database refuses the row it writes, such as one with an `at` above 2^53 - 1.
	 */
	readonly commit: (playerId: string, entry: CommitEntry) => Promise<CommitResult>;
}

/** A farm as stored: the state after action `seq`, which took effect at `at` (ms), not advanced. */
export interface FarmRecord {
	readonly state: FarmState;
	readonly seq: number;
	readonly at: number;
}

export interface CommitEntry {
	/** The seq the farm was loaded at; the commit writes `expectedSeq + 1`. */
	readonly expectedSeq: number;
	readonly action: Action;
	/** The server time the action takes effect at, in ms. */
	readonly at: number;
	/** A UUID, scoped to the farm (ADR-0007, section 3). */
	readonly idempotencyKey: string;
	/** The farm after the action, written only as a snapshot (every 100th action). */
	readonly next: FarmState;
	/** Stored with the key, and returned as-is when the key comes again. */
	readonly answer: Answer;
}

export type CommitResult =
	| { readonly kind: "committed"; readonly seq: number }
	| { readonly kind: "duplicate"; readonly answer: Answer }
	| { readonly kind: "conflict" }
	| { readonly kind: "rateLimited" };

/** A snapshot as the store hands it to `replay`: the farm after `seq`, under `rulesVersion`. */
interface StoredSnapshot {
	readonly seq: number;
	readonly state: FarmState;
	readonly rulesVersion: number;
}

/** A log row as the store hands it to `replay`: the action accepted as `seq`, at `at` (ms). */
interface StoredRow {
	readonly seq: number;
	readonly at: number;
	readonly action: Action;
	readonly rulesVersion: number;
}

/**
 * What the store is built from (ADR-0001; ADR-0007, section 2): the client, and the rules'
 * `newFarm`, `replay` and `rulesVersion` as plain values, so the store imports `db` and the sim as
 * types only.
 */
export interface StoreDeps {
	readonly db: Db;
	/**
	 * The rules version stamped on every row and snapshot this store writes: the rules' own
	 * (`Rules.rulesVersion`), so a rules bump can't leave rows stamped with a stale one (#443).
	 */
	readonly rulesVersion: number;
	/**
	 * The per-farm rate limit (T7; #871), from `config/`: the most actions a farm may have accepted
	 * in any second. The commit counts the farm's log rows in the second up to the new action's `at`.
	 */
	readonly actionsPerSecond: number;
	/** A new farm for `farmId` under the current version: the farm before its first action. */
	readonly newFarm: (farmId: string) => FarmState;
	/**
	 * The farm from `snapshot` (or a new one) after `rows` (the rows after it, in seq order), each
	 * under its own version, given a version upgrade to the current version and not advanced past
	 * the last row. Throws on a refused or out-of-order row and on an unknown or decreasing version
	 * (`@/server/rules`).
	 */
	readonly replay: (
		farmId: string,
		snapshot: StoredSnapshot | null,
		rows: readonly StoredRow[],
	) => FarmState;
}

/** A snapshot is taken at every seq that is a multiple of this (B100; ADR-0001). */
const snapshotEvery = 100;

/**
 * Pinned, not left to the role's default: under repeatable read the loser of a race would throw a
 * serialization error instead of seeing the winner's row, so neither `conflict` nor `duplicate`
 * would hold (MUST-13.2, MUST-13.3).
 */
const readCommitted = { isolationLevel: "read committed" } as const;

/** The rate limit's window (T7; #340): `actionsPerSecond` counts the rows within this many ms. */
export const rateWindowMs = 1000;

export function createStore(deps: StoreDeps): GameStore {
	const { db, rulesVersion } = deps;
	return {
		load: async (playerId) => await readFarm(db, deps, playerId),

		processed: async (playerId, idempotencyKey) => await findAnswer(db, playerId, idempotencyKey),

		async commit(playerId, entry) {
			const { expectedSeq } = entry;
			if (!Number.isSafeInteger(expectedSeq) || expectedSeq < 0) {
				// The conditional insert is the only seq guard (ADR-0007, section 5, Q6), so a seq that
				// isn't one never reaches it: a string "5" would write seq "51".
				throw new RangeError(
					`Store error: expectedSeq must be a non-negative safe integer, got ${String(expectedSeq)}.`,
				);
			}

			const seq = expectedSeq + 1;
			return await db.transaction(async (tx): Promise<CommitResult> => {
				// The row at expectedSeq is the farm's latest while the farm is at expectedSeq, and a log
				// row never changes, so this read can't go stale before the insert below decides.
				const latest = expectedSeq === 0 ? null : await findVersion(tx, playerId, expectedSeq);
				checkForward(latest, rulesVersion);
				// The rate limit counts the rows up to expectedSeq, so they must all be visible: the row
				// at expectedSeq is, and a log row is written only after its predecessor (#871). A farm
				// not at expectedSeq would conflict at the insert below anyway.
				if (expectedSeq > 0 && latest === null) {
					return await settleUnwritten(tx, playerId, entry.idempotencyKey, { kind: "conflict" });
				}

				if (await isOverRate(tx, playerId, entry, deps.actionsPerSecond)) {
					return await settleUnwritten(tx, playerId, entry.idempotencyKey, { kind: "rateLimited" });
				}

				// The farm's first action under this version: its base snapshot is the farm `load` gives
				// at expectedSeq, read before the row below is in the log (ADR-0006, section 3).
				const base =
					latest !== null && latest < rulesVersion ? await readFarm(tx, deps, playerId) : null;
				// One row claims the key and the next seq together, and only while the farm is at
				// expectedSeq: the seq is taken if another commit got there first, and the row before
				// it must exist, so the log has no gaps (ADR-0007, section 5, Q6). A raw template, as
				// postgres.js 4.x types the parameters server-side (Q9); the casts pin each type, since
				// `$n = 0` alone would be read as an integer and overflow past 2^31 - 1.
				const appended = await tx.execute(sql`
					insert into ${actions}
						(farm_id, seq, at, action, idempotency_key, answer, rules_version)
					select
						${playerId}::uuid, ${seq}::bigint, ${entry.at}::bigint,
						${JSON.stringify(entry.action)}::jsonb, ${entry.idempotencyKey}::uuid,
						${JSON.stringify(entry.answer)}::jsonb, ${rulesVersion}::integer
					where ${expectedSeq}::bigint = 0 or exists (
						select 1 from ${actions}
						where farm_id = ${playerId}::uuid and seq = ${expectedSeq}::bigint
					)
					on conflict do nothing
					returning 1`);
				if (appended.length === 0) {
					return await settleUnwritten(tx, playerId, entry.idempotencyKey, { kind: "conflict" });
				}

				// The append above won this seq, so no other commit for this farm races these writes,
				// and `base` was read with the farm at expectedSeq: a later row would have failed it.
				const written = [
					...(base === null ? [] : [{ seq: expectedSeq, at: base.at, state: base.state }]),
					...(seq % snapshotEvery === 0 ? [{ seq, at: entry.at, state: entry.next }] : []),
				];
				if (written.length > 0) {
					await tx
						.insert(snapshots)
						.values(written.map((snapshot) => ({ farmId: playerId, rulesVersion, ...snapshot })))
						// A snapshot is a cache: one already at this seq and version mustn't fail the append.
						.onConflictDoNothing();
				}

				return { kind: "committed", seq };
			}, readCommitted);
		},
	};
}

/**
 * Throws the store error for a farm whose latest row is under a higher version than this store's:
 * an instance older than the farm writes nothing and answers 503 (ADR-0006, section 8).
 */
export function checkForward(latest: number | null, rulesVersion: number): void {
	if (latest !== null && latest > rulesVersion) {
		throw new Error(
			`Store error: the farm's latest action is under rules version ${String(latest)}, above this store's ${String(rulesVersion)}.`,
		);
	}
}

// METRICS (MUST-19; #966)

/**
 * The playtest metrics' writes: one insert per table, never in a farm's transaction (the caller
 * runs them after the response), and no reads, since game_api may only insert. A Repository beside
 * `GameStore` rather than in it, so the farm's store and its fakes don't carry the metrics.
 */
export interface MetricsStore {
	/** Appends one game request's phases (MUST-19.1). */
	readonly recordLatency: (sample: LatencySample) => Promise<void>;
	/** Appends one batch of the client's counts for the farm (MUST-19.2). */
	readonly recordReport: (farmId: string, report: BatchReport) => Promise<void>;
	/** Appends a row per thing reached (MUST-19.3), timed from the farm's first action (seq 1). */
	readonly recordUnlocks: (farmId: string, unlocked: Unlocked) => Promise<void>;
}

/** What one newly answered action reached, at its server time `at` (ms). */
export interface Unlocked {
	readonly at: number;
	readonly rulesVersion: number;
	/** A Level (`reached: "3"`) or a facility tier (`reached: "bakery:2"`). */
	readonly unlocks: readonly { readonly kind: "level" | "tier"; readonly reached: string }[];
}

/** A game route's phases, in ms; null for a phase that never ran (a 401 has no `load`). */
export type LatencySample = Required<Omit<typeof latencySamples.$inferInsert, "id" | "at">>;

export function createMetricsStore(db: Db): MetricsStore {
	return {
		async recordLatency(sample) {
			await db.insert(latencySamples).values(sample);
		},

		async recordReport(farmId, { predicted, reconciled }) {
			await db.insert(reconciliationReports).values({ farmId, predicted, reconciled });
		},

		async recordUnlocks(farmId, { at, rulesVersion, unlocks }) {
			// One statement reads the first action's time where it writes; the casts pin the types.
			await db.execute(sql`
				insert into ${unlockEvents} (farm_id, kind, reached, since_created_ms, rules_version)
				select ${farmId}::uuid, unlock.kind, unlock.reached, ${at}::bigint - first.at,
					${rulesVersion}::integer
				from ${actions} as first,
					jsonb_to_recordset(${JSON.stringify(unlocks)}::jsonb) as unlock(kind text, reached text)
				where first.farm_id = ${farmId}::uuid and first.seq = 1`);
		},
	};
}

// PROFILES (MUST-09.5; #872)

/**
 * The player's display name, beside the farm rather than in it: a name isn't farm history, so it
 * has no action, no seq and no replay (ADR-0001). A Repository of its own, as `MetricsStore` is,
 * so the farm's store and its fakes don't carry it.
 */
export interface ProfileStore {
	/** The player's display name, or `null` until they pick one. */
	readonly readName: (playerId: string) => Promise<string | null>;
	/**
	 * Sets the player's display name, replacing any earlier one. Throws when the database refuses
	 * it: a name `http/` would refuse, or a player with no `auth.users` row.
	 */
	readonly writeName: (playerId: string, name: string) => Promise<void>;
}

export function createProfileStore(db: Db): ProfileStore {
	return {
		async readName(playerId) {
			const [row] = await db
				.select({ name: players.displayName })
				.from(players)
				.where(eq(players.playerId, playerId));
			return row?.name ?? null;
		},

		async writeName(playerId, name) {
			await db
				.insert(players)
				.values({ playerId, displayName: name })
				.onConflictDoUpdate({ target: players.playerId, set: { displayName: name } });
		},
	};
}

// AUDITS (MUST-16.2, 16.3; #878, #879)

/**
 * The audit's read of the log (ADR-0001's `AuditableStore`): a Repository beside `GameStore`, as
 * `ProfileStore` is, so the farm's store and its fakes don't carry it. It never writes.
 */
export interface AuditStore {
	/**
	 * The farm as it was at server time `t`, advanced to it: its actions up to and including `t`,
	 * from the newest snapshot among them, through `rebuildAt`. A farm with no action by then is a
	 * new farm at seq 0, and so is an id no player has. Throws as `load` does. The caller refuses a
	 * `t` after server time: this reads history, not a forecast.
	 */
	readonly stateAt: (farmId: string, t: number) => Promise<FarmAt>;
	/**
	 * Everything stored for the farm, for the audit to compare (MUST-16.3): both lists empty for a
	 * farm with no action, and for an id no player has. As stored, with none of `load`'s checks, so
	 * a missing row is the audit's to find, not a store error.
	 */
	readonly readLog: (farmId: string) => Promise<FarmLog>;
}

/** Every row of a farm in seq order, each with the hash its player was answered, and every snapshot. */
export interface FarmLog {
	/** `answerHash` is null when the stored answer holds none, which only an edit can do. */
	readonly rows: readonly (StoredRow & { readonly answerHash: string | null })[];
	readonly snapshots: readonly (StoredSnapshot & { readonly at: number })[];
}

/** A farm rebuilt at a time, in the shape of `rulesVersion`. */
export interface FarmAt {
	readonly state: FarmState;
	/** The last action at or before the time, 0 before the first. */
	readonly seq: number;
	/** The rules version it was advanced under: the next row's, or the current one (ADR-0006, s. 9). */
	readonly rulesVersion: number;
}

/** What the audit store is built from: the client, and the rules' `rebuildAt` as a plain value. */
export interface AuditStoreDeps {
	readonly db: Db;
	/** The farm at `t` from its history up to then, and its rules version (`@/server/rules`). */
	readonly rebuildAt: (
		farmId: string,
		history: {
			readonly snapshot: StoredSnapshot | null;
			readonly rows: readonly StoredRow[];
			/** The version of the first row after `t`, or null when there is none. */
			readonly nextVersion: number | null;
		},
		t: number,
	) => Omit<FarmAt, "seq">;
}

export function createAuditStore({ db, rebuildAt }: AuditStoreDeps): AuditStore {
	return {
		async stateAt(farmId, t) {
			const { seq, ...history } = await db.transaction(async (tx) => {
				const seq = await findSeqAt(tx, farmId, t);
				const [snapshot, nextVersion] = await Promise.all([
					findSnapshot(tx, farmId, seq),
					findVersion(tx, farmId, seq + 1),
				]);
				const rows = await readRows(tx, farmId, { after: snapshot?.seq ?? 0, through: seq });
				return { seq, snapshot, nextVersion, rows };
			}, oneMoment);
			return { ...rebuildAt(farmId, history, t), seq };
		},

		readLog: async (farmId) =>
			await db.transaction(async (tx) => {
				const [rows, held] = await Promise.all([
					tx
						.select({ ...rowColumns, answerHash: sql<string | null>`${actions.answer} ->> 'hash'` })
						.from(actions)
						.where(eq(actions.farmId, farmId))
						.orderBy(asc(actions.seq)),
					tx
						.select(snapshotColumns)
						.from(snapshots)
						.where(eq(snapshots.farmId, farmId))
						.orderBy(asc(snapshots.seq), asc(snapshots.rulesVersion)),
				]);
				return {
					rows: rows.map((row) => ({ ...row, action: readAction(row.action) })),
					snapshots: held.map((snapshot) => ({ ...snapshot, state: readState(snapshot.state) })),
				};
			}, oneMoment),
	};
}

/** A log row's columns as `replay` takes them. */
const rowColumns = {
	seq: actions.seq,
	at: actions.at,
	action: actions.action,
	rulesVersion: actions.rulesVersion,
};

const snapshotColumns = {
	seq: snapshots.seq,
	at: snapshots.at,
	state: snapshots.state,
	rulesVersion: snapshots.rulesVersion,
};

/** Every read of one audit sees the log at one moment, whatever the player does meanwhile. */
const oneMoment = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

/** The seq of the farm's last action at or before `t`, or 0 when there is none. */
async function findSeqAt(handle: Pick<Db, "select">, farmId: string, t: number): Promise<number> {
	const [row] = await handle
		.select({ seq: actions.seq })
		.from(actions)
		.where(and(eq(actions.farmId, farmId), lte(actions.at, t)))
		.orderBy(desc(actions.seq))
		.limit(1);
	return row?.seq ?? 0;
}

/**
 * `load`, read on `handle`: the client, or a commit's transaction, which reads the farm it is
 * about to write a base snapshot of.
 */
async function readFarm(
	handle: Pick<Db, "select">,
	{ newFarm, replay }: StoreDeps,
	playerId: string,
): Promise<FarmRecord> {
	const snapshot = await findSnapshot(handle, playerId);
	const from = snapshot ?? { seq: 0, at: 0 };
	const rows = await readRows(handle, playerId, { after: from.seq });
	if (snapshot === null && rows.length === 0) return { state: newFarm(playerId), seq: 0, at: 0 };

	// Called even with no row after the snapshot: an older version's snapshot still gets its version
	// upgrade (ADR-0006, section 5, step 4).
	const state = replay(playerId, snapshot, rows);
	// Unadvanced: at the last row, or at the snapshot when no row follows it.
	const { seq, at } = rows.at(-1) ?? from;
	return { state, seq, at };
}

/** The farm's log rows after seq `after`, up to and including `through` when given, in seq order. */
async function readRows(
	handle: Pick<Db, "select">,
	playerId: string,
	{ after, through = Number.MAX_SAFE_INTEGER }: { after: number; through?: number },
): Promise<readonly StoredRow[]> {
	const rows = await handle
		.select(rowColumns)
		.from(actions)
		.where(and(eq(actions.farmId, playerId), gt(actions.seq, after), lte(actions.seq, through)))
		.orderBy(asc(actions.seq));
	const [first] = rows;
	if (first !== undefined && first.seq !== after + 1) {
		// `replay` checks the seqs too; the store keeps its own check of this boundary, so a lost
		// row here is a store error whatever `replay` it was handed (#443).
		throw new Error(
			`Store error: the first log row after seq ${String(after)} is seq ${String(first.seq)}, not seq ${String(after + 1)}.`,
		);
	}

	return rows.map((row) => ({ ...row, action: readAction(row.action) }));
}

/**
 * The newest snapshot, at or before seq `through` when given: the highest seq, and at one seq the
 * higher rules version (ADR-0006, s. 5).
 */
async function findSnapshot(
	handle: Pick<Db, "select">,
	playerId: string,
	through: number = Number.MAX_SAFE_INTEGER,
): Promise<{ seq: number; at: number; state: FarmState; rulesVersion: number } | null> {
	const [snapshot] = await handle
		.select(snapshotColumns)
		.from(snapshots)
		.where(and(eq(snapshots.farmId, playerId), lte(snapshots.seq, through)))
		.orderBy(desc(snapshots.seq), desc(snapshots.rulesVersion))
		.limit(1);
	return snapshot === undefined ? null : { ...snapshot, state: readState(snapshot.state) };
}

/**
 * What a commit that wrote nothing answers: `duplicate` with the first answer when a commit already
 * used the key, otherwise `unwritten`. A key committed by now is visible to this new statement
 * under read committed; one still in flight isn't, so that call gets `unwritten`.
 */
async function settleUnwritten(
	handle: Pick<Db, "select">,
	playerId: string,
	idempotencyKey: string,
	unwritten: Extract<CommitResult, { kind: "conflict" | "rateLimited" }>,
): Promise<CommitResult> {
	const answer = await findAnswer(handle, playerId, idempotencyKey);
	return answer === null ? unwritten : { kind: "duplicate", answer };
}

/**
 * True when the farm already has `limit` actions in the second up to `entry.at` (T7; #340): the
 * rows after `entry.at - rateWindowMs`, among the `limit` rows up to `expectedSeq`. A row's `at`
 * never falls below its predecessor's (the rules refuse a time before the farm's), so no older row
 * can be in the window, and the count reads at most `limit` rows by the primary key.
 */
async function isOverRate(
	handle: Pick<Db, "select">,
	playerId: string,
	{ expectedSeq, at }: Pick<CommitEntry, "expectedSeq" | "at">,
	limit: number,
): Promise<boolean> {
	if (expectedSeq < limit) return false;

	const [row] = await handle
		.select({ recent: sql<number>`count(*)::integer` })
		.from(actions)
		.where(
			and(
				eq(actions.farmId, playerId),
				gt(actions.seq, expectedSeq - limit),
				gt(actions.at, at - rateWindowMs),
			),
		);
	return (row?.recent ?? 0) >= limit;
}

/** The rules version of the farm's row at `seq`, or `null` when there is none. */
async function findVersion(
	handle: Pick<Db, "select">,
	playerId: string,
	seq: number,
): Promise<number | null> {
	const [row] = await handle
		.select({ rulesVersion: actions.rulesVersion })
		.from(actions)
		.where(and(eq(actions.farmId, playerId), eq(actions.seq, seq)));
	return row?.rulesVersion ?? null;
}

/** The answer stored with the key on this farm, read on `handle`: the client, or a transaction. */
async function findAnswer(
	handle: Pick<Db, "select">,
	playerId: string,
	idempotencyKey: string,
): Promise<Answer | null> {
	const [row] = await handle
		.select({ answer: actions.answer })
		.from(actions)
		.where(and(eq(actions.farmId, playerId), eq(actions.idempotencyKey, idempotencyKey)));
	return row === undefined ? null : readAnswer(row.answer);
}

// The jsonb columns come back as parsed JSON with no runtime check (ADR-0007, section 5, Q4): the
// store wrote each from the type it is read as, and game_api may only append, so the log keeps it.
function readState(value: unknown): FarmState {
	return value as FarmState;
}

function readAction(value: unknown): Action {
	return value as Action;
}

function readAnswer(value: unknown): Answer {
	return value as Answer;
}
