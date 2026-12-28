import type { BatchReport, ErrorCode, FarmEnvelope } from "@/contract";

import type { ActionResult, Api, ApiFailure } from "../api";
import { withoutAction, type PendingAction } from "./pending";

// The send loop (ADR-0010, section 5; ADR-0007, section 3, "Errors"): one action in flight at a
// time, in the order the player acted, so the server applies them in the order they were predicted
// and each is sent with the seq its predecessor confirmed.

export interface SyncDeps {
	readonly api: Pick<Api, "sendAction">;
	/** The part of the store's state the loop reads, so this module needs no `FarmStore`. */
	readonly get: () => {
		readonly pending: readonly PendingAction[];
		readonly confirmed: FarmEnvelope | null;
	};
	/** Takes the server's farm with `pending` still to apply; false when the store stopped. */
	readonly confirm: (farm: FarmEnvelope, pending: readonly PendingAction[]) => boolean;
	/** Drops the pending action with `key` and shows `reason`; null when the sim refused it (422). */
	readonly undo: (key: string, reason: string | null) => void;
	/** Shows or clears "Reconnecting…" (MUST-12.5). */
	readonly setReconnecting: (isReconnecting: boolean) => void;
	/** True when the server's farm for `entry` differs from its prediction (MUST-12.4). */
	readonly isReconciled: (entry: PendingAction, farm: FarmEnvelope) => boolean;
	/** The answered actions since the server last accepted a report, which each send carries. */
	readonly counts: ReportCounts;
}

/** The client's side of the reconciliation metric (MUST-19.2, #966); the loop changes it. */
export interface ReportCounts {
	predicted: number;
	reconciled: number;
}

/** At most 3 retries after the first send (MUST-12.5). */
const maxRetries = 3;
const defaultRetryMs = 1000;
/** The most a report holds, as the server checks it (#966). */
const maxReportCount = 1000;
const givenUp = "The game server did not answer, so the action was undone. Please try again.";

// ADR-0007's errors table: these are retried with the same key; every other error is final.
const retried: ReadonlySet<ApiFailure["error"]> = new Set<ErrorCode | "network">([
	"busy",
	"internal",
	"rate_limited",
	"network",
]);

/** Sends the pending actions one at a time until none is left or the store stops. */
export async function sendPending(deps: SyncDeps): Promise<void> {
	for (let next = deps.get().pending[0]; next !== undefined; next = deps.get().pending[0]) {
		const isRunning = await sendWithRetries(deps, next);
		if (!isRunning) return;
	}
}

/**
 * Sends one action until it is answered; false when the store stopped (a rules version change). An
 * action the store let go of meanwhile (a sign-out, #1537) is neither retried nor answered: the
 * next request would carry it to another player's farm, and its answer holds the farm left behind.
 */
async function sendWithRetries(deps: SyncDeps, entry: PendingAction): Promise<boolean> {
	for (let attempt = 0; isWaiting(deps, entry); attempt++) {
		const result = await send(deps, entry);
		if (!isWaiting(deps, entry)) return true;

		// MUST-12.5: a lost connection shows "Reconnecting…" while the same key is retried, and any
		// answer, or giving up, clears it.
		deps.setReconnecting(!result.ok && result.error === "network" && attempt < maxRetries);
		if (result.ok) return settle(deps, entry, result.farm);

		if (!retried.has(result.error)) {
			// The sim's sentence names content ids, so the store words the refusal itself (#1052).
			deps.undo(entry.idempotencyKey, result.error === "refused" ? null : result.message);
			return true;
		}

		if (attempt === maxRetries) {
			deps.undo(entry.idempotencyKey, givenUp);
			return true;
		}

		await wait(result.retryAfterMs ?? defaultRetryMs);
	}
	return true;
}

function isWaiting(deps: SyncDeps, entry: PendingAction): boolean {
	return deps.get().pending.some((one) => one.idempotencyKey === entry.idempotencyKey);
}

async function send(deps: SyncDeps, entry: PendingAction): Promise<ActionResult> {
	const report = readReport(deps.counts);
	const result = await deps.api.sendAction({
		action: entry.action,
		expectedSeq: deps.get().confirmed?.seq ?? 0,
		idempotencyKey: entry.idempotencyKey,
		report,
	});
	// A 200 means the server took the report: what it held is counted, the rest goes in the next.
	if (result.ok && report !== null) {
		deps.counts.predicted -= report.predicted;
		deps.counts.reconciled -= report.reconciled;
	}
	return result;
}

/** The counts as a report the server accepts: capped, and none while nothing was answered. */
function readReport({ predicted, reconciled }: ReportCounts): BatchReport | null {
	if (predicted === 0) return null;

	const capped = Math.min(predicted, maxReportCount);
	return { predicted: capped, reconciled: Math.min(reconciled, capped) };
}

/** Counts the answered action, then takes the server's farm (MUST-12.4: a snap, no message). */
function settle(deps: SyncDeps, entry: PendingAction, farm: FarmEnvelope): boolean {
	deps.counts.predicted += 1;
	if (deps.isReconciled(entry, farm)) deps.counts.reconciled += 1;
	const rest = withoutAction(deps.get().pending, entry.idempotencyKey);
	return deps.confirm(farm, rest);
}

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
