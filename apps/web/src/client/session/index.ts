import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The browser's session (ADR-0010, "Sync module"; ADR-0007, section 4): the only code that talks
// to Supabase Auth. The default browser persistence keeps the session across reloads (MUST-09.2),
// and a first visit signs in anonymously (MUST-09.1), never a failed refresh (#882).

/** The player's access token. Both calls return `null` when Auth can't give one (offline, say). */
export interface Session {
	getAccessToken(): Promise<string | null>;
	refreshAccessToken(): Promise<string | null>;
}

/** The part of supabase-js's client this module uses, so a test can pass a fake. */
export type AuthClient = Pick<
	SupabaseClient["auth"],
	"getSession" | "refreshSession" | "signInAnonymously"
>;

/**
 * Wraps an auth client. An expected failure is a `null` token; nothing here throws. It signs in
 * anonymously only when Auth has no session and no error, and this tab has never seen the player's
 * session (#882): a sign-in saves a new player over the stored one, and an anonymous player has no
 * way back to the old farm.
 */
export function createSession(auth: AuthClient): Session {
	// Once this tab has held the player's session, or Auth reported one it couldn't refresh, a
	// missing session means Auth dropped it here; a reload decides whether to start a new farm.
	let hasPlayer = false;
	// Two callers at once share one read, so a first visit can't sign in twice.
	let inFlight: Promise<string | null> | null = null;

	const readToken = async (): Promise<string | null> => {
		const stored = await readStoredSession(auth);
		if (stored.kind === "session") {
			hasPlayer = true;
			return stored.token;
		}

		if (stored.kind === "unreachable") {
			hasPlayer = true;
			return null;
		}

		if (hasPlayer) return null;

		const token = readAccessToken(await auth.signInAnonymously());
		if (token !== null) hasPlayer = true;
		return token;
	};

	return {
		async getAccessToken() {
			inFlight ??= readToken();
			try {
				return await inFlight;
			} finally {
				inFlight = null;
			}
		},
		async refreshAccessToken() {
			return readAccessToken(await auth.refreshSession());
		},
	};
}

let browserSession: Session | null = null;

/**
 * The one session of this tab, built on first use from the public Supabase variables. Throws when
 * one is missing, with a sentence that names it and no value (#684): a deploy without them is a
 * setup mistake, not a player's. The store logs it to the console and shows "Try again".
 */
export function getBrowserSession(): Session {
	if (browserSession !== null) return browserSession;

	// Each variable is read by its full name, so Next inlines it into the client bundle.
	const url = process.env["NEXT_PUBLIC_SUPABASE_URL"]?.trim() ?? "";
	const key = process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]?.trim() ?? "";
	const missing = [
		...(url === "" ? ["URL (NEXT_PUBLIC_SUPABASE_URL)"] : []),
		...(key === "" ? ["publishable key (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)"] : []),
	];
	if (missing.length > 0) {
		const verb = missing.length === 1 ? "is" : "are";
		throw new Error(
			`The game isn't configured: the Supabase ${missing.join(" and ")} ${verb} missing.`,
		);
	}

	browserSession = createSession(createClient(url, key).auth);
	return browserSession;
}

// The waits before each retry of a `getSession` that failed, in ms (#882): 3.5 s at most before the
// player sees "try again". auth-js answers a failed refresh of the same token from a 60 s cache,
// so these catch a refresh another tab won or a blip, and Try again catches the rest.
const retryDelaysMs = [500, 1_000, 2_000] as const;

type StoredSession =
	| { readonly kind: "session"; readonly token: string }
	| { readonly kind: "none" }
	| { readonly kind: "unreachable" };

/**
 * Reads Auth's session, retrying a failure. `none` is auth-js's own word that storage holds no
 * session: in 2.119.2 `getSession` returns no session and no error only then (`__loadSession`). An
 * error comes from refreshing an expired stored session; after a 5xx or a network failure the
 * session stays stored, so it is `unreachable` once the retries run out. After a 4xx, auth-js has
 * already removed it, and the next reload finds `none`.
 */
async function readStoredSession(auth: AuthClient): Promise<StoredSession> {
	for (const delayMs of [0, ...retryDelaysMs]) {
		if (delayMs > 0) await wait(delayMs);

		const { data, error } = await auth.getSession();
		if (error !== null) continue;

		return data.session === null
			? { kind: "none" }
			: { kind: "session", token: data.session.access_token };
	}

	return { kind: "unreachable" };
}

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function readAccessToken(result: { data: { session: { access_token: string } | null } }) {
	return result.data.session?.access_token ?? null;
}
