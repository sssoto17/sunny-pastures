import { expect, inject } from "vitest";

import { withDatabase, type Sql } from "./database.mjs";

// The acceptance suite's helpers (ADR-0007 section 6, "Acceptance tests"; #386). They reach the app
// and Supabase Auth over HTTP, with `fetch`, and import nothing from apps/ or packages/ (Fallow's
// `acceptance` zone): a refactor of the server can't reshape what these tests expect. Only what has
// no route goes to the database instead, through `editDatabase` (#877).

/**
 * An action a new farm accepts: plant wheat on the first plot. M3's content written out, never
 * imported: a new farm has 50 coins and empty plots, and wheat's seed costs 2 coins.
 */
export const plantWheat = { action: { type: "plant", plot: 0, crop: "wheat" }, expectedSeq: 0 };

/** The farm's second action after `plantWheat`: wheat on the second plot, leaving 46 coins. */
export const plantPlot1 = { action: { type: "plant", plot: 1, crop: "wheat" }, expectedSeq: 1 };

/** A fresh anonymous player. The tokens are secrets: never print or log one. */
export interface Player {
	/** The player's id, which is also their farm's (ADR-0007 section 3). */
	readonly id: string;
	readonly accessToken: string;
	readonly refreshToken: string;
}

/** What a test sends to the game API besides the path. Every field is optional. */
export interface ApiRequest {
	/** The bearer token; leave it out to send no `Authorization` header. */
	readonly player?: Player;
	/** Leave it out for a GET with no body and a POST with one; `PUT /api/player` sets it (#872). */
	readonly method?: "PUT";
	/** Sent as is, after the defaults, so a test can replace or remove one (`null` removes). */
	readonly headers?: Readonly<Record<string, string | null>>;
	/**
	 * A string is sent as is, and a stream as is with no `Content-Length`, so it goes out chunked
	 * (T8); anything else is sent as JSON.
	 */
	readonly body?: unknown;
}

/** What a test sends to Supabase Auth besides the path: a POST, unless `method` says otherwise. */
export interface AuthRequest {
	readonly player?: Player;
	readonly method?: "PUT";
	readonly body: object;
}

/** Auth's response; an empty body, as a sign-out's, reads as "". It can hold a token: never print it. */
export interface AuthResponse {
	readonly status: number;
	readonly body: unknown;
}

/** A response, its body already read: parsed JSON, or the raw text when it isn't JSON. */
export interface ApiResponse {
	readonly status: number;
	readonly headers: Headers;
	readonly body: unknown;
	/** The body as received, for a byte-for-byte comparison ("the farm reads byte-identical"). */
	readonly text: string;
}

/**
 * Signs up a new anonymous player over Supabase Auth's HTTP API, `POST /auth/v1/signup` with no
 * email or phone and the publishable key (ADR-0007 section 4, Q3), so each test has its own player
 * and farm, isolated by key, with nothing to clean up (#333, "Patterns"). A failure names Auth's
 * status and error code only, never the key or a token.
 */
export async function signUpPlayer(): Promise<Player> {
	return readSession(await callAuth("/signup", { body: {} }), "Anonymous sign-up");
}

/**
 * Signs up an account and gives it the admin role, `app_metadata.role` (ADR-0007 section 4, "The
 * admin role"), as scripts/grant-admin.sh does, but in the database: the suite never holds the
 * secret key that script needs. Auth puts the role in the next token, so the session is refreshed.
 */
export async function signUpAdmin(): Promise<Player> {
	const player = await signUpPlayer();
	const granted = await editDatabase(
		(sql) => sql`
			update auth.users
			set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'
			where id = ${player.id}`,
	);
	expect(granted.count, "accounts given the admin role").toBe(1);

	return await refreshSession(player);
}

/** The same player with a new access token, which carries their account's metadata as it is now. */
export async function refreshSession({ refreshToken }: Player): Promise<Player> {
	const response = await callAuth("/token?grant_type=refresh_token", {
		body: { refresh_token: refreshToken },
	});
	return readSession(response, "A session refresh");
}

/**
 * Sends one request to Supabase Auth's HTTP API with the publishable key, and `player`'s token when
 * given. Never print the answer: it can hold a token.
 */
export async function callAuth(path: string, request: AuthRequest): Promise<AuthResponse> {
	const { supabaseUrl, supabasePublishableKey } = inject("target");
	const headers = new Headers({
		apikey: supabasePublishableKey,
		"Content-Type": "application/json",
	});
	if (request.player !== undefined) {
		headers.set("Authorization", `Bearer ${request.player.accessToken}`);
	}
	const response = await fetch(`${supabaseUrl}/auth/v1${path}`, {
		method: request.method ?? "POST",
		headers,
		body: JSON.stringify(request.body),
	});
	return { status: response.status, body: parseBody(await response.text()) };
}

/**
 * Runs `work` on the local stack's database as its admin, for what has no route: the admin role, and
 * T10's edits to stored rows. Throws when ADMIN_DATABASE_URL isn't set, as for a hosted preview.
 */
export async function editDatabase<T>(work: (sql: Sql) => Promise<T>): Promise<T> {
	const { adminDatabaseUrl } = inject("target");
	if (adminDatabaseUrl === null) {
		throw new Error("This acceptance test needs ADMIN_DATABASE_URL. Run pnpm db:env.");
	}

	return await withDatabase(adminDatabaseUrl, work);
}

/**
 * Sends one request to the app under test: a GET with no body, a POST with one, or the `method`
 * given. A POST defaults to `Content-Type: application/json` and a fresh `Idempotency-Key`, as the
 * M4 client sends them (ADR-0007 section 3, "Request"); a PUT to the JSON type alone.
 */
export async function callApi(path: string, request: ApiRequest = {}): Promise<ApiResponse> {
	const method = request.method ?? (request.body === undefined ? "GET" : "POST");
	const headers = new Headers();
	if (method === "POST") {
		headers.set("Content-Type", "application/json");
		headers.set("Idempotency-Key", crypto.randomUUID());
	}
	if (method === "PUT") headers.set("Content-Type", "application/json");
	if (request.player !== undefined) {
		headers.set("Authorization", `Bearer ${request.player.accessToken}`);
	}
	for (const [name, value] of Object.entries(request.headers ?? {})) {
		if (value === null) headers.delete(name);
		else headers.set(name, value);
	}

	const body = encodeBody(request.body);
	// Node's fetch sends a stream body only with `duplex: "half"`, which the DOM types don't know.
	const init: RequestInit & { duplex?: "half" } = {
		method,
		headers,
		...(body === null ? {} : { body }),
		...(body instanceof ReadableStream ? { duplex: "half" } : {}),
	};
	const response = await fetch(`${inject("target").baseUrl}${path}`, init);
	const text = await response.text();
	return { status: response.status, headers: response.headers, body: parseBody(text), text };
}

/**
 * Loads the player's farm with `GET /api/farm`, checked 200. The attack tests compare its `text`
 * before and after an attack: "nothing is written" means the farm reads byte-identical (#387).
 */
export async function loadFarm(player: Player): Promise<ApiResponse> {
	const response = await callApi("/api/farm", { player });
	expect(response.status).toBe(200);

	return response;
}

/** A phase the game API times (ADR-0007 section 3, "Headers"); `total` is always sent. */
export type Phase = "load" | "sim" | "commit";

/**
 * Checks the headers every game API response carries, errors included (ADR-0007 section 3,
 * "Headers"): `Rules-Version: 4` (the current rules version since #1144, ADR-0006),
 * `Cache-Control: no-store`, and a `Server-Timing` of exactly `phases` and `total`, each with a duration. A phase that never ran
 * is left out, so a GET that timed `sim` or `commit`, or a refused request that timed a phase it
 * never reached, fails here.
 */
export function expectContractHeaders(response: ApiResponse, phases: readonly Phase[] = []): void {
	expect(response.headers.get("Rules-Version")).toBe("13");
	expect(response.headers.get("Cache-Control")).toBe("no-store");

	const timing = response.headers.get("Server-Timing") ?? "";
	const metrics = timing.split(",").map((metric) => metric.trim().split(";"));
	const names = metrics.map(([name]) => name);
	expect(names.sort()).toStrictEqual([...phases, "total"].sort());
	for (const [, duration] of metrics) expect(duration).toMatch(/^dur=\d+(\.\d+)?$/);
}

function encodeBody(body: unknown): string | ReadableStream<Uint8Array> | null {
	if (body === undefined) return null;
	if (typeof body === "string" || body instanceof ReadableStream) return body;

	return JSON.stringify(body);
}

function parseBody(text: string): unknown {
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return text;
	}
}

/** The player an Auth answer signs in. A failure names `what`, the status and Auth's code only. */
export function readSession({ status, body }: AuthResponse, what: string): Player {
	if (status !== 200 || !isSession(body)) {
		throw new Error(
			`${what} failed (status ${String(status)}, code ${readErrorCode(body)}). Is the stack running with anonymous sign-ins on?`,
		);
	}

	return { id: body.user.id, accessToken: body.access_token, refreshToken: body.refresh_token };
}

function isSession(
	body: unknown,
): body is { access_token: string; refresh_token: string; user: { id: string } } {
	if (typeof body !== "object" || body === null) return false;

	const { access_token, refresh_token, user } = body as Record<string, unknown>;
	return (
		typeof access_token === "string" &&
		typeof refresh_token === "string" &&
		typeof user === "object" &&
		user !== null &&
		"id" in user &&
		typeof user.id === "string"
	);
}

// Auth's error body carries `error_code` (or the older `code`); neither holds a secret.
function readErrorCode(body: unknown): string {
	if (typeof body !== "object" || body === null) return "none";

	const code = "error_code" in body ? body.error_code : "code" in body ? body.code : undefined;
	return typeof code === "string" || typeof code === "number" ? String(code) : "none";
}
