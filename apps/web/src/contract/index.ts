import type { FarmState } from "@sunny-pastures/sim";

// The game API's response types (ADR-0007, section 3), shared by the server and the browser
// (ADR-0010, section 5), so the client never imports server code. Types only: this module has no
// runtime code, and its zone sees the sim's types, never its values (.fallowrc.jsonc).

/**
 * The closed set of error codes a game API error body carries (#330, "Errors"; ADR-0007, section
 * 3), so the client can switch on it exhaustively.
 */
export type ErrorCode =
	| "bad_request"
	| "unauthorized"
	| "forbidden"
	| "too_large"
	| "unsupported_media_type"
	| "refused"
	| "rate_limited"
	| "busy"
	| "internal";

/** The body of every game API error. */
export interface ErrorBody {
	readonly error: ErrorCode;
	readonly message: string;
}

/**
 * The farm both routes return (ADR-0007, section 3, "Response"): the state after action `seq`,
 * which took effect at `at` (ms), not advanced past it, under rules version `rulesVersion`.
 */
export interface FarmEnvelope {
	readonly seq: number;
	readonly at: number;
	readonly state: FarmState;
	readonly rulesVersion: number;
}

/** What `POST /api/farm/actions` answers for an accepted action, stored with its key (ADR-0001). */
export interface Answer {
	readonly seq: number;
	readonly hash: string;
	readonly rebased: boolean;
	readonly retries: number;
}

/**
 * What `GET /api/audit` answers the admin (MUST-16.2; #878): the farm rebuilt at server time `t`,
 * without the farm itself (admin, 22 Dec 2026).
 */
export interface AuditReport {
	/** The audited farm's id, which is its player's. */
	readonly farm: string;
	/** The server time it was rebuilt at, in ms. */
	readonly t: number;
	/** Its last action at or before `t`, 0 before the first. */
	readonly seq: number;
	/** The rules version it was advanced and checked under (ADR-0006, section 9). */
	readonly rulesVersion: number;
	/** The state hash of the farm at `t`. */
	readonly hash: string;
	/** Every invariant it breaks, a phrase each; empty when none is broken. */
	readonly faults: readonly string[];
}

/** `report` on `POST /api/farm/actions`: counts since the last accepted one (MUST-19.2, #966). */
export interface BatchReport {
	readonly predicted: number;
	readonly reconciled: number;
}

/**
 * The player as the game API shows them (MUST-09.5; #872): beside the farm on `GET /api/farm`, and
 * the body of `PUT /api/player`. `name` is `null` until the player picks one on first play.
 */
export interface PlayerProfile {
	readonly name: string | null;
}
