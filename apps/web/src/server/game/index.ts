import "server-only";

import { stateHash, type Action, type FarmState } from "@sunny-pastures/sim";

import type { Answer, AuditReport, BatchReport, FarmEnvelope } from "@/contract";
import type { PlayerId } from "@/server/auth";
import type { Rules } from "@/server/rules";
import type { AuditStore, FarmRecord, GameStore, MetricsStore } from "@/server/store";
import type { Timing } from "@/server/timing";

import { findUnlocks } from "./unlocks";

/**
 * What the game loop runs on (ADR-0007, section 2: dependency injection by argument). `api/`
 * builds one per request, since `timing` accumulates one request's phases.
 */
export interface GameDeps {
	readonly store: GameStore;
	readonly rules: Pick<Rules, "sim" | "rulesVersion" | "content">;
	/** This request's recorder: `load` (store reads), `sim` and `commit` (#394). */
	readonly timing: Timing;
	/** Server time in ms (`Date.now` in `api/`). `submitAction` reads it once per request (T1). */
	readonly serverTime: () => number;
	/** Where a newly answered action's metrics go (MUST-19.2, 19.3); null while they are off (#966). */
	readonly metrics: GameMetrics | null;
}

/** The metrics' writes, and `defer`, which runs each after the response and logs a failure. */
export interface GameMetrics {
	readonly store: Pick<MetricsStore, "recordReport" | "recordUnlocks">;
	readonly defer: (write: () => Promise<void>) => void;
}

/** One action as the request checks read it (`ActionRequest` in `http/`, #395). */
export interface SubmitRequest {
	readonly action: Action;
	/** The seq the client last saw. It only sets `answer.rebased` (ADR-0007, section 3). */
	readonly expectedSeq: number;
	/** A UUID scoped to the player's farm (MUST-13.2). */
	readonly idempotencyKey: string;
	/** The client's metrics counts, written only when this request commits the action (#966). */
	readonly report: BatchReport | null;
}

/**
 * What `submitAction` did. `answered`: the action is in the log, now or by an earlier request with
 * the same key; `answer` is the stored one (ADR-0001). `refused`: the rules refused it, nothing was
 * written, and `reason` is the sim's sentence word for word (422, MUST-12.3). `rateLimited`: the
 * farm already has the most actions a second allows, nothing was written, and the client retries
 * with the same key (429, T7; #871).
 */
export type SubmitResult =
	| { readonly kind: "answered"; readonly answer: Answer; readonly farm: FarmEnvelope }
	| { readonly kind: "refused"; readonly reason: string }
	| { readonly kind: "rateLimited" }
	| Busy;

/** What `loadFarm` found. */
export type LoadResult = { readonly kind: "loaded"; readonly farm: FarmEnvelope } | Busy;

/**
 * The farm can't be served now, and the client retries with the same key (503 `busy`, ADR-0007,
 * section 3, "Errors"). `conflicts`: still conflicting after the last retry, and nothing was
 * written (MUST-13.3). `store`: the store threw, as on an unknown rules version (ADR-0006, sections
 * 5 and 8). The action may be in the log even so (a commit whose reply was lost, or a resend whose
 * fresh load failed), and the retry with the same key then gets its answer. `error` is for the
 * server's log, never for the response body.
 */
export type Busy =
	| { readonly kind: "busy"; readonly cause: "conflicts" }
	| { readonly kind: "busy"; readonly cause: "store"; readonly error: unknown };

/** Retries after a conflict, so at most 4 commits per request (MUST-13.3). */
const maxRetries = 3;

/**
 * Runs one action on the player's farm (`POST /api/farm/actions`): ADR-0001's loop, processed →
 * load → advance → apply → commit, retried on a conflict. A key the farm has used gets its stored
 * answer unchanged, even when the action would now be refused (MUST-13.2), with a fresh load as its
 * farm. On `answered` for a new commit, the farm is the one committed, at the action's `at`, and
 * only then are the metrics written: a resend, a refusal or a busy writes none (#966).
 */
export async function submitAction(
	deps: GameDeps,
	playerId: PlayerId,
	request: SubmitRequest,
): Promise<SubmitResult> {
	const { store, rules, timing } = deps;
	const { action, idempotencyKey } = request;
	// Server time, read once per request and never taken from the client (T1, MUST-11.1): every
	// attempt below starts from it.
	const stampedAt = deps.serverTime();

	// Asked before the rules run, as a resent action may no longer be valid (ADR-0001).
	const resent = await findResend(deps, playerId, idempotencyKey);
	if (resent !== null) return resent;

	for (let retries = 0; retries <= maxRetries; retries++) {
		const loaded = await callStore(deps, "load", () => store.load(playerId));
		if (!loaded.ok) return loaded.busy;

		const farm = loaded.value;
		// A request that lost a race loads the winner's action, stamped later than its own: it takes
		// effect at the farm's time instead, as the rules refuse a time before it (ADR-0003, D7), and
		// the loser must still commit on its retry (MUST-13.3). Both times are the server's. It
		// takes the farm's own time, the one `apply` checks, so a store inconsistency can't reach
		// the player as a refusal about time.
		const at = Math.max(stampedAt, farm.state.time);
		const step = timing.withTiming("sim", () => runStep(rules, farm, request, at, retries));
		if (!step.ok) {
			// Asked again before a refusal: a resend that raced its first commit missed it above, then
			// loaded that commit, so the rules refused the action a second time. It gets its first
			// answer, not a 422 (ADR-0001, amended 6 Nov after #8).
			return (
				(await findResend(deps, playerId, idempotencyKey)) ?? {
					kind: "refused",
					reason: step.reason,
				}
			);
		}

		const { next, answer } = step;
		const committed = await callStore(deps, "commit", () =>
			store.commit(playerId, { expectedSeq: farm.seq, action, at, idempotencyKey, next, answer }),
		);
		if (!committed.ok) return committed.busy;

		const outcome = committed.value;
		if (outcome.kind === "committed") {
			recordAnswered(deps, playerId, request.report, { before: farm.state, after: next, at });
			return {
				kind: "answered",
				answer,
				farm: buildEnvelope(deps, { seq: outcome.seq, at, state: next }),
			};
		}

		// A request with the same key committed between `processed` and this commit.
		if (outcome.kind === "duplicate") return await answerResend(deps, playerId, outcome.answer);

		// Not retried here: a retry within the second would count against the same farm (T7).
		if (outcome.kind === "rateLimited") return outcome;

		// `conflict`: another action took the seq and nothing was written, so load it and run again.
	}

	return { kind: "busy", cause: "conflicts" };
}

/** Reads the player's farm (`GET /api/farm`). Never writes (MUST-11.5). */
export async function loadFarm(deps: GameDeps, playerId: PlayerId): Promise<LoadResult> {
	const loaded = await callStore(deps, "load", () => deps.store.load(playerId));
	if (!loaded.ok) return loaded.busy;

	return { kind: "loaded", farm: buildEnvelope(deps, loaded.value) };
}

/** What an audit runs on: its own store and the rules' check, and none of the loop's deps. */
export interface AuditDeps {
	readonly audits: AuditStore;
	readonly rules: Pick<Rules, "listFaults" | "listMismatches">;
	readonly timing: Timing;
}

/** What `auditFarm` found. */
export type AuditResult = { readonly kind: "audited"; readonly audit: AuditReport } | Busy;

/**
 * Rebuilds a farm at server time `t` from its log and checks it against MUST-14's invariants, and
 * compares its whole log with its answers and snapshots (`GET /api/audit`, MUST-16.2, 16.3; #878,
 * #879). Never writes. A farm whose log was edited is flagged even when the edit keeps it from being
 * rebuilt; one that can't be rebuilt with nothing to explain it is the store's error, as on a load,
 * so it is `busy` with the reason for the server's log.
 */
export async function auditFarm(deps: AuditDeps, farmId: string, t: number): Promise<AuditResult> {
	const { audits, rules, timing } = deps;
	const log = await callStore(deps, "load", () => audits.readLog(farmId));
	if (!log.ok) return log.busy;

	const mismatches = timing.withTiming("sim", () => rules.listMismatches(farmId, log.value));
	const rebuilt = await rebuildFarm(deps, farmId, t);
	if (!rebuilt.ok && mismatches.length === 0) return rebuilt.busy;

	const farm = rebuilt.ok ? rebuilt.value : unbuilt;
	return { kind: "audited", audit: { farm: farmId, t, ...farm, mismatches } };
}

/** What an audit says of the farm at `t`. */
type RebuiltFarm = Pick<AuditReport, "seq" | "rulesVersion" | "hash" | "faults">;

/** A flagged farm that can't be rebuilt at `t`. */
const unbuilt: RebuiltFarm = { seq: null, rulesVersion: null, hash: null, faults: [] };

/** The farm at `t`, checked. An edited snapshot may hold no farm at all, so the check can throw too. */
async function rebuildFarm(
	{ audits, rules, timing }: AuditDeps,
	farmId: string,
	t: number,
): Promise<Stored<RebuiltFarm>> {
	const rebuilt = await callStore({ timing }, "load", () => audits.stateAt(farmId, t));
	if (!rebuilt.ok) return rebuilt;

	const { state, seq, rulesVersion } = rebuilt.value;
	try {
		const value = timing.withTiming("sim", () => ({
			seq,
			rulesVersion,
			hash: stateHash(state),
			faults: rules.listFaults({ state, rulesVersion }),
		}));
		return { ok: true, value };
	} catch (error) {
		return { ok: false, busy: { kind: "busy", cause: "store", error } };
	}
}

/** One attempt's sim work: the farm after the action, and the answer to commit with it. */
type Step =
	| { readonly ok: true; readonly next: FarmState; readonly answer: Answer }
	| { readonly ok: false; readonly reason: string };

/**
 * Applies the action to the loaded farm at `at`. `apply` advances the farm to `at` before it
 * applies the action (ADR-0003), which is the loop's advance step. `rebased` says the action ran on
 * a farm other than the one the client saw, so its prediction needs reconciling (ADR-0001).
 */
function runStep(
	{ sim }: GameDeps["rules"],
	farm: FarmRecord,
	{ action, expectedSeq }: SubmitRequest,
	at: number,
	retries: number,
): Step {
	const result = sim.apply(farm.state, action, at);
	if (!result.ok) return result;

	const next = result.state;
	return {
		ok: true,
		next,
		answer: {
			seq: farm.seq + 1,
			hash: stateHash(next),
			rebased: expectedSeq !== farm.seq,
			retries,
		},
	};
}

/**
 * Defers a newly committed action's metrics (#966): its report, and what it reached from the farm
 * it loaded (not advanced: a Level reached while away counts here) to the farm it committed.
 */
function recordAnswered(
	{ metrics, rules }: GameDeps,
	playerId: PlayerId,
	report: BatchReport | null,
	{ before, after, at }: { before: FarmState; after: FarmState; at: number },
): void {
	if (metrics === null) return;

	const { store, defer } = metrics;
	if (report !== null) defer(() => store.recordReport(playerId, report));

	const unlocks = findUnlocks(rules.content, before, after);
	if (unlocks.length > 0) {
		defer(() => store.recordUnlocks(playerId, { at, rulesVersion: rules.rulesVersion, unlocks }));
	}
}

/** The stored answer for a resent key, with the farm as it is now (ADR-0007, section 3). */
async function answerResend(
	deps: GameDeps,
	playerId: PlayerId,
	answer: Answer,
): Promise<SubmitResult> {
	const loaded = await loadFarm(deps, playerId);
	return loaded.kind === "loaded" ? { kind: "answered", answer, farm: loaded.farm } : loaded;
}

/**
 * The result for a key the farm has used: its stored answer, unchanged, with the farm as it is now
 * (MUST-13.2; ADR-0007, section 3). `null` when no commit has used the key.
 */
async function findResend(
	deps: GameDeps,
	playerId: PlayerId,
	idempotencyKey: string,
): Promise<SubmitResult | null> {
	const processed = await callStore(deps, "load", () =>
		deps.store.processed(playerId, idempotencyKey),
	);
	if (!processed.ok) return processed.busy;
	if (processed.value === null) return null;

	return await answerResend(deps, playerId, processed.value);
}

/** A store call's value, or the `busy` its throw becomes. */
type Stored<T> =
	{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly busy: Busy };

/**
 * Runs one store call, timed as `phase`. A throw is a store error, so it becomes `busy` (ADR-0006,
 * sections 5 and 8), and so is a throw from the `replay` it runs (`@/server/rules`). Only the store
 * is caught: a bug in the loop, or in `apply` or `stateHash`, still throws and reaches the route as
 * a 500.
 */
async function callStore<T>(
	{ timing }: Pick<GameDeps, "timing">,
	phase: "load" | "commit",
	call: () => Promise<T>,
): Promise<Stored<T>> {
	try {
		return { ok: true, value: await timing.withTiming(phase, call) };
	} catch (error) {
		return { ok: false, busy: { kind: "busy", cause: "store", error } };
	}
}

function buildEnvelope({ rules }: GameDeps, { seq, at, state }: FarmRecord): FarmEnvelope {
	return { seq, at, state, rulesVersion: rules.rulesVersion };
}
