import "server-only";

import type { Action } from "@sunny-pastures/sim";

import type { BatchReport, ErrorBody, ErrorCode } from "@/contract";

import { hasExactKeys, isJsonObject, isWholeNumber, readAction, type JsonObject } from "./actions";
import { readBodyText } from "./body";

/** A checked request, or the error that refuses it. */
export type Checked<T> =
	| { readonly ok: true; readonly value: T }
	| { readonly ok: false; readonly problem: RequestProblem };

/** One action to run, read from `POST /api/farm/actions` (#330, "Request"). */
export interface ActionRequest {
	readonly action: Action;
	/** The seq the client last saw; it only sets `answer.rebased` (ADR-0001). */
	readonly expectedSeq: number;
	/** A UUID, in lower case, so one key has one spelling in the store. */
	readonly idempotencyKey: string;
	/** The client's metrics counts (MUST-19.2, #966); null when the body has none. */
	readonly report: BatchReport | null;
}

/** Why the request checks refused a request: a code and a sentence fixed in this module. */
export type RequestProblem = (typeof requestProblems)[keyof typeof requestProblems];

/**
 * An error to send. Only a refusal carries text from outside this module, the sim's reason, a
 * sentence a player reads (ADR-0003, section 4); every other message is fixed here, so no stack
 * trace or SQL can reach a body.
 */
export type Problem =
	| RequestProblem
	| { readonly error: "refused"; readonly reason: string }
	| { readonly error: keyof typeof fixedMessages };

/**
 * What every game API response carries besides its body (#330, "Headers"). `rulesVersion` is the
 * rules the server checked the request under. `serverTiming` renders the `Server-Timing` value
 * when the response is built, so the caller renders it after `total` is recorded; `null` sends no
 * header (the shape of #394's renderer).
 */
export interface ResponseMeta {
	readonly rulesVersion: number;
	readonly serverTiming: () => string | null;
}

/**
 * Checks `POST /api/farm/actions` before anything else reads it, in the order the contract sets
 * (#330, "Request"): a `Content-Type` other than JSON is 415; a body over 4 KiB is 413, from
 * `Content-Length` first and then by capping the bytes read; bad JSON, a bad shape, an extra key,
 * a bad `report` or a bad `Idempotency-Key` is 400. It reads the body, so it runs once per request.
 */
export async function readActionRequest(request: Request): Promise<Checked<ActionRequest>> {
	const parsed = await readJsonBody(request);
	if (!parsed.ok) return parsed;

	const body = parsed.value;
	if (!isJsonObject(body) || !hasExactKeys(body, readBodyKeys(body))) return refuse("badBody");
	if (!isWholeNumber(body["expectedSeq"])) return refuse("badSeq");

	const action = readAction(body["action"]);
	if (action === null) return refuse("badAction");

	const report = readReport(body);
	if (!report.ok) return refuse("badReport");

	const key = request.headers.get("Idempotency-Key");
	if (key === null || !uuidPattern.test(key)) return refuse("badKey");

	return {
		ok: true,
		value: {
			action,
			expectedSeq: body["expectedSeq"],
			idempotencyKey: key.toLowerCase(),
			report: report.value,
		},
	};
}

/** The display name to set, read from `PUT /api/player` (MUST-09.5; #872). */
export interface NameRequest {
	/** Trimmed, each run of white space one space, 1 to 24 characters (code points). */
	readonly name: string;
}

/**
 * Checks `PUT /api/player` with the action route's 415 → 413 → 400 order, then its body: exactly
 * `{ name }`, a string that is 1 to 24 characters once trimmed, with no control or bidi override
 * character (which could hide or reorder it on a friend's screen). A query is 400, so no other
 * player can be named (T5). Names are 400, not 422, since their rule is shape, not game (T8).
 */
export async function readNameRequest(request: Request): Promise<Checked<NameRequest>> {
	const parsed = await readJsonBody(request);
	if (!parsed.ok) return parsed;

	const body = parsed.value;
	if (!isJsonObject(body) || !hasExactKeys(body, ["name"])) return refuse("badNameBody");

	const name = typeof body["name"] === "string" ? normaliseName(body["name"]) : null;
	if (name === null) return refuse("badName");

	return readFarmRequest(request).ok ? { ok: true, value: { name } } : refuse("query");
}

/**
 * Checks `GET /api/farm`: any query parameter is 400, so another farm can't even be named (T5;
 * ADR-0007, section 3).
 */
export function readFarmRequest(request: Request): Checked<null> {
	return new URL(request.url).search === "" ? { ok: true, value: null } : refuse("query");
}

/** Which farm to audit, and at which server time, read from `GET /api/audit` (MUST-16.2; #878). */
export interface AuditRequest {
	/** The farm's UUID, in lower case. */
	readonly farm: string;
	/** A server time in ms, no later than now. */
	readonly t: number;
}

/**
 * Checks `GET /api/audit`: exactly `farm`, a UUID, and `t`, a whole number of ms, once each, and
 * nothing else. A `t` after `serverTime` is refused: an audit reads history, not a forecast
 * (ADR-0001). Each failure is 400.
 */
export function readAuditRequest(request: Request, serverTime: number): Checked<AuditRequest> {
	const { searchParams } = new URL(request.url);
	const [farm, t] = [searchParams.get("farm"), searchParams.get("t")];
	// A repeated or unknown parameter makes the count differ from the two that are read.
	if (farm === null || t === null || searchParams.size !== 2) return refuse("badAuditQuery");
	if (!uuidPattern.test(farm)) return refuse("badFarm");

	// Digits only, so "", "1e3" and " 5" aren't times, though Number() would read each.
	const time = /^\d+$/.test(t) ? Number(t) : NaN;
	if (!isWholeNumber(time)) return refuse("badTime");
	if (time > serverTime) return refuse("futureTime");

	return { ok: true, value: { farm: farm.toLowerCase(), t: time } };
}

/** Builds every game API error response: the one place an error body is made (#330, "Errors"). */
export function buildErrorResponse(problem: Problem, meta: ResponseMeta): Response {
	const body: ErrorBody = {
		error: problem.error,
		message: readMessage(problem),
	};
	const response = Response.json(body, {
		status: statuses[problem.error],
		headers: buildHeaders(meta),
	});
	// MUST-13.3: still conflicting after 3 retries; the client resends with the same key. T7: the
	// rate limit counts one second's actions, so a second later the farm has room again (#871).
	if (problem.error === "busy" || problem.error === "rate_limited") {
		response.headers.set("Retry-After", "1");
	}
	return response;
}

/** Builds a 200 response with the headers every game API response carries. */
export function buildJsonResponse(body: object, meta: ResponseMeta): Response {
	return Response.json(body, { headers: buildHeaders(meta) });
}

// T8: the largest action is well under 200 bytes; 4 KiB leaves room without letting a client make
// the server hold much (#330).
const maxBodyBytes = 4096;

// Far above the handful of actions between two reports, and a cap on a forged one (T8, #966).
const maxReportCount = 1000;

// A table, not a ternary, to keep readActionRequest's branches within the complexity limit (#503).
const readFailures = { too_large: "tooLarge", not_utf8: "notUtf8" } as const;

// 1 to 24 characters: with the `u` flag `.` is one code point, as the database's `char_length`
// counts it (#872), and `s` lets it match any of them.
const nameLength = /^.{1,24}$/su;

// C0 and C1 controls; the bidi marks, embeddings, overrides and isolates (U+061C, U+200E–U+200F,
// U+202A–U+202E, U+2066–U+2069), which can reorder the text around a name; and the invisible
// spaces (U+200B, U+2060, U+FEFF), which could make a name that looks blank. The zero-width joiner
// (U+200D) stays: emoji are built with it.
const hiddenCharacters = /[\p{Cc}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/u;

// RFC 9562's text form, any version, either case (the client sends crypto.randomUUID()).
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Each refusal's code and sentence, fixed here so a parser's own error text never reaches a body.
const requestProblems = {
	notJson: {
		error: "unsupported_media_type",
		message: "The request body must be JSON, sent as application/json.",
	},
	tooLarge: { error: "too_large", message: "The request body is larger than 4 KiB." },
	badLength: { error: "bad_request", message: "The Content-Length header is not a whole number." },
	notUtf8: { error: "bad_request", message: "The request body is not UTF-8 text." },
	badJson: { error: "bad_request", message: "The request body is not valid JSON." },
	badBody: {
		error: "bad_request",
		message:
			"The request body must hold action, expectedSeq and an optional report, and nothing else.",
	},
	badSeq: { error: "bad_request", message: "The expectedSeq must be a whole number of 0 or more." },
	badAction: { error: "bad_request", message: "The action matches no action the game knows." },
	badReport: {
		error: "bad_request",
		message:
			"The report must hold predicted and reconciled, whole numbers up to 1000, with reconciled no more than predicted.",
	},
	badKey: { error: "bad_request", message: "The Idempotency-Key header must be a UUID." },
	badAuditQuery: {
		error: "bad_request",
		message: "The query must hold farm and t, once each, and nothing else.",
	},
	badFarm: { error: "bad_request", message: "The farm must be a UUID." },
	badTime: {
		error: "bad_request",
		message: "The time t must be a whole number of milliseconds, 0 or more.",
	},
	futureTime: { error: "bad_request", message: "The time t is later than the server's time." },
	query: { error: "bad_request", message: "This route takes no query parameters." },
	badNameBody: {
		error: "bad_request",
		message: "The request body must hold name, and nothing else.",
	},
	badName: {
		error: "bad_request",
		message: "A name must be 1 to 24 characters, with no control characters.",
	},
} as const satisfies Record<string, { error: ErrorCode; message: string }>;

const statuses = {
	bad_request: 400,
	unauthorized: 401,
	forbidden: 403,
	too_large: 413,
	unsupported_media_type: 415,
	refused: 422,
	rate_limited: 429,
	busy: 503,
	internal: 500,
} as const satisfies Record<ErrorCode, number>;

const fixedMessages = {
	unauthorized: "The request has no valid session. Sign in again.",
	forbidden: "Only the admin can use this route.",
	rate_limited: "Too many requests. Wait a moment, then try again.",
	busy: "The farm is busy. Try again in a moment.",
	internal: "Something went wrong on the server. Try again.",
} as const satisfies Partial<Record<ErrorCode, string>>;

// #330, "Headers": on every response, errors included. The client compares `Rules-Version` with
// its own rules to tell a stale client from a refusal (ADR-0006, "The client").
function buildHeaders(meta: ResponseMeta): Headers {
	const headers = new Headers({
		"Rules-Version": String(meta.rulesVersion),
		"Cache-Control": "no-store",
	});
	const timing = meta.serverTiming();
	if (timing !== null) headers.set("Server-Timing", timing);
	return headers;
}

/**
 * The body as JSON, after the checks every body takes in the contract's order (#330, "Request"): a
 * `Content-Type` other than JSON is 415; a body over 4 KiB is 413, from `Content-Length` first and
 * then by capping the bytes read; bytes that aren't UTF-8 or JSON are 400.
 */
async function readJsonBody(request: Request): Promise<Checked<unknown>> {
	if (!isJson(request.headers.get("Content-Type"))) return refuse("notJson");

	const length = request.headers.get("Content-Length");
	if (length !== null && !/^\d+$/.test(length)) return refuse("badLength");
	if (length !== null && Number(length) > maxBodyBytes) return refuse("tooLarge");

	const read = await readBodyText(request.body, maxBodyBytes);
	if (!read.ok) return refuse(readFailures[read.reason]);

	const parsed = parseJson(read.text);
	return parsed.ok ? { ok: true, value: parsed.value } : refuse("badJson");
}

/** `raw` trimmed, with each run of white space as one space; null when it breaks the name rule. */
function normaliseName(raw: string): string | null {
	// Tabs and line breaks are white space, collapsed below; every other control is refused. The
	// check runs before trimming, since `\s` and `trim()` count U+FEFF as white space too and would
	// pass it as a space. A lone surrogate is one code point here but no character to Postgres (#872
	// review).
	const spaced = raw.replace(/[\t\n\r]/g, " ");
	if (!spaced.isWellFormed() || hiddenCharacters.test(spaced)) return null;

	const name = spaced.trim().replace(/\s+/g, " ");
	return nameLength.test(name) ? name : null;
}

function refuse(problem: keyof typeof requestProblems): { ok: false; problem: RequestProblem } {
	return { ok: false, problem: requestProblems[problem] };
}

// `application/json`, alone or with a UTF-8 charset (RFC 8259 makes JSON UTF-8), in any case.
function isJson(contentType: string | null): boolean {
	return (
		contentType !== null &&
		/^application\/json\s*(;\s*charset\s*=\s*"?utf-8"?\s*)?$/i.test(contentType)
	);
}

// A result, not a sentinel: `null` is valid JSON, so it can't stand for "not JSON".
function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
	try {
		return { ok: true, value: JSON.parse(text) };
	} catch {
		return { ok: false };
	}
}

// The body's keys: `report` is the one that may be left out (#966).
function readBodyKeys(body: JsonObject): readonly string[] {
	return Object.hasOwn(body, "report")
		? ["action", "expectedSeq", "report"]
		: ["action", "expectedSeq"];
}

/** The body's report, or null for none: exact keys, counts to the cap, `reconciled ≤ predicted`. */
function readReport(body: JsonObject): { ok: true; value: BatchReport | null } | { ok: false } {
	if (!Object.hasOwn(body, "report")) return { ok: true, value: null };

	const { report } = body;
	if (!isJsonObject(report) || !hasExactKeys(report, ["predicted", "reconciled"])) {
		return { ok: false };
	}

	const { predicted, reconciled } = report;
	const isCount = (n: unknown): n is number => isWholeNumber(n) && n <= maxReportCount;
	return isCount(predicted) && isCount(reconciled) && reconciled <= predicted
		? { ok: true, value: { predicted, reconciled } }
		: { ok: false };
}

function readMessage(problem: Problem): string {
	if ("message" in problem) return problem.message;
	if ("reason" in problem) return problem.reason;

	return fixedMessages[problem.error];
}
