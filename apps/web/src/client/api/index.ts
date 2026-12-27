import type { Action } from "@sunny-pastures/sim";

import type { Answer, BatchReport, ErrorCode, FarmEnvelope, PlayerProfile } from "@/contract";

import { getBrowserSession, type Session } from "../session";

// The game API calls (ADR-0010, "Sync module"; ADR-0007, sections 3 and 4): native `fetch`, a
// result union instead of exceptions (ADR-0003, section 4), and one refresh-and-retry on a 401.

/** A failed call: the API's error code, or `"network"` when no answer came back. */
export interface ApiFailure {
	readonly ok: false;
	readonly error: ErrorCode | "network";
	readonly message: string;
	/** From `Retry-After`, in ms; `null` when the response had none. */
	readonly retryAfterMs: number | null;
}

/** The farm, and the player's display name beside it: `null` until they pick one (#872). */
export type LoadResult =
	| { readonly ok: true; readonly farm: FarmEnvelope; readonly name: PlayerProfile["name"] }
	| ApiFailure;

/** The display name the server kept: trimmed, with each run of spaces as one (#872). */
export type NameResult = { readonly ok: true; readonly name: string } | ApiFailure;

export type ActionResult =
	{ readonly ok: true; readonly answer: Answer; readonly farm: FarmEnvelope } | ApiFailure;

export interface ActionRequest {
	readonly action: Action;
	readonly expectedSeq: number;
	readonly idempotencyKey: string;
	/** The metrics counts since the last accepted report (MUST-19.2, #966); null sends none. */
	readonly report: BatchReport | null;
}

/** What the calls need from outside, so a test passes a fake `fetch` and a fake session. */
export interface ApiDeps {
	readonly fetch: (path: string, init: RequestInit) => Promise<Response>;
	readonly session: Session;
}

export interface Api {
	loadFarm(): Promise<LoadResult>;
	sendAction(request: ActionRequest): Promise<ActionResult>;
	/** Sets the player's display name with `PUT /api/player` (MUST-09.5). */
	setName(name: string): Promise<NameResult>;
}

// A table, not a switch over strings: `satisfies Record<ErrorCode, true>` fails tsc when the
// contract adds a code the client doesn't know.
const knownErrors = {
	bad_request: true,
	unauthorized: true,
	forbidden: true,
	too_large: true,
	unsupported_media_type: true,
	refused: true,
	rate_limited: true,
	busy: true,
	internal: true,
} as const satisfies Record<ErrorCode, true>;

export function createApi(deps: ApiDeps): Api {
	return {
		loadFarm: async () => {
			const outcome = await callWithRetry(deps, "/api/farm", { method: "GET" });
			if (outcome.kind === "failed") return outcome.failure;
			const farm = readFarm(outcome.body);
			return farm === null ? badResponse() : { ok: true, farm, name: readName(outcome.body) };
		},
		sendAction: async ({ action, expectedSeq, idempotencyKey, report }) => {
			const outcome = await callWithRetry(deps, "/api/farm/actions", {
				method: "POST",
				body: JSON.stringify(
					report === null ? { action, expectedSeq } : { action, expectedSeq, report },
				),
				headers: new Headers({
					"Content-Type": "application/json",
					"Idempotency-Key": idempotencyKey,
				}),
			});
			if (outcome.kind === "failed") return outcome.failure;
			const farm = readFarm(outcome.body);
			const answer = readAnswer(outcome.body);
			return farm === null || answer === null ? badResponse() : { ok: true, answer, farm };
		},
		setName: async (name) => {
			const outcome = await callWithRetry(deps, "/api/player", {
				method: "PUT",
				body: JSON.stringify({ name }),
				headers: new Headers({ "Content-Type": "application/json" }),
			});
			if (outcome.kind === "failed") return outcome.failure;
			const kept = readName(outcome.body);
			return kept === null ? badResponse() : { ok: true, name: kept };
		},
	};
}

/**
 * The game API over the browser's `fetch` and session, what `Game` builds its store over. Both are
 * read only when a call is made, so building it before the farm loads touches neither.
 */
export function createBrowserApi(): Api {
	return createApi({
		fetch: (path, init) => globalThis.fetch(path, init),
		session: {
			getAccessToken: () => getBrowserSession().getAccessToken(),
			refreshAccessToken: () => getBrowserSession().refreshAccessToken(),
		},
	});
}

type Outcome =
	| { readonly kind: "ok"; readonly body: unknown }
	| { readonly kind: "failed"; readonly status: number; readonly failure: ApiFailure };

/** Sends the request; a 401 refreshes the token once and sends it once more (ADR-0007, section 4). */
async function callWithRetry(deps: ApiDeps, path: string, init: RequestInit): Promise<Outcome> {
	const first = await callOnce(deps, path, init, () => deps.session.getAccessToken());
	if (first.kind === "failed" && first.status === 401) {
		return await callOnce(deps, path, init, () => deps.session.refreshAccessToken());
	}
	return first;
}

async function callOnce(
	deps: ApiDeps,
	path: string,
	init: RequestInit,
	getToken: () => Promise<string | null>,
): Promise<Outcome> {
	// No token: Auth couldn't be reached, or couldn't refresh the player's session. The session never
	// starts a new farm over it (#882), so the player waits and tries again.
	const token = await getToken();
	if (token === null) {
		return fail(
			401,
			"unauthorized",
			"Your farm could not be reached. Wait a moment, then try again.",
			null,
		);
	}

	const headers = new Headers(init.headers);
	headers.set("Authorization", `Bearer ${token}`);

	let response: Response;
	try {
		response = await deps.fetch(path, { ...init, headers });
	} catch {
		return fail(0, "network", "The game server could not be reached.", null);
	}

	const body = await readJson(response);
	if (response.ok) return { kind: "ok", body };
	return {
		kind: "failed",
		status: response.status,
		failure: {
			ok: false,
			error: readErrorCode(body),
			message: readMessage(body),
			retryAfterMs: readRetryAfter(response),
		},
	};
}

function fail(
	status: number,
	error: ApiFailure["error"],
	message: string,
	retryAfterMs: number | null,
): Outcome {
	return { kind: "failed", status, failure: { ok: false, error, message, retryAfterMs } };
}

function badResponse(): ApiFailure {
	return {
		ok: false,
		error: "internal",
		message: "The game server's answer was not understood.",
		retryAfterMs: null,
	};
}

async function readJson(response: Response): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		return null;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function readErrorCode(body: unknown): ErrorCode {
	const code = isRecord(body) ? body["error"] : null;
	return typeof code === "string" && Object.hasOwn(knownErrors, code)
		? (code as ErrorCode)
		: "internal";
}

function readMessage(body: unknown): string {
	const message = isRecord(body) ? body["message"] : null;
	return typeof message === "string" ? message : "The game server could not do that.";
}

/** `Retry-After` in whole seconds (the only form the server sends) as ms; anything else is `null`. */
function readRetryAfter(response: Response): number | null {
	const seconds = Number(response.headers.get("Retry-After"));
	return response.headers.has("Retry-After") && Number.isFinite(seconds) && seconds >= 0
		? seconds * 1000
		: null;
}

// The server is ours and the contract is shared, so a success body is checked only for its shape.
function readFarm(body: unknown): FarmEnvelope | null {
	const farm = isRecord(body) ? body["farm"] : null;
	return isRecord(farm) ? (farm as unknown as FarmEnvelope) : null;
}

/** `player.name`, or null when the player has none yet (or the body names none). */
function readName(body: unknown): string | null {
	const player = isRecord(body) ? body["player"] : null;
	const name = isRecord(player) ? player["name"] : null;
	return typeof name === "string" ? name : null;
}

function readAnswer(body: unknown): Answer | null {
	const answer = isRecord(body) ? body["answer"] : null;
	return isRecord(answer) ? (answer as unknown as Answer) : null;
}
