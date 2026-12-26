import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { browserMarks, type Marks } from "./marks";

export type { Mark, Marks } from "./marks";

// The browser's session (ADR-0010, "Sync module"; ADR-0007, section 4): the only code that talks
// to Supabase Auth. The default browser persistence keeps the session across reloads (MUST-09.2),
// and a first visit signs in anonymously (MUST-09.1), never a failed refresh (#882). A player can
// link Google, sign in with it in another browser, and sign out of this one (MUST-20, #1229).

/**
 * The player's access token. Both calls return `null` when Auth can't give one (offline, say), and
 * `getAccessToken` after a sign-out, until the player picks a farm.
 */
export interface Session {
	getAccessToken(): Promise<string | null>;
	refreshAccessToken(): Promise<string | null>;
}

/** The session with the player's account (MUST-20). Nothing here throws on an expected failure. */
export interface AccountSession extends Session {
	readAccount(): Promise<Account>;
	/** Leaves for Google to link it to this anonymous player; only a failure comes back. */
	linkGoogle(): Promise<Redirect>;
	/** Leaves for Google to open that account's farm in this browser. */
	signInWithGoogle(): Promise<Redirect>;
	/** What a link started in this browser came back with; `none` once read, or with no link. */
	finishGoogleReturn(): Promise<GoogleReturn>;
	/** Ends this browser's session only (`scope: 'local'`); no farm starts until the player asks. */
	signOut(): Promise<{ readonly kind: "signedOut" | "failed" }>;
	/** Signs in anonymously after a sign-out: a new farm, by the player's own choice. */
	startNewFarm(): Promise<string | null>;
}

export type Account =
	| { readonly kind: "anonymous" }
	| { readonly kind: "linked"; readonly email: string | null }
	| { readonly kind: "signedOut" };

export interface Redirect {
	readonly kind: "redirecting" | "conflict" | "failed";
}

export interface GoogleReturn {
	readonly kind: "none" | "linked" | "conflict" | "failed";
}

/** The part of supabase-js's client this module uses, so a test can pass a fake. */
export type AuthClient = Pick<
	SupabaseClient["auth"],
	| "getSession"
	| "refreshSession"
	| "signInAnonymously"
	| "initialize"
	| "linkIdentity"
	| "signInWithOAuth"
	| "signOut"
>;

export interface SessionOptions {
	/** Where Google sends the player back: the app's own origin, never read from the URL (T14). */
	readonly redirectTo: string;
	readonly marks: Marks;
}

/**
 * Wraps an auth client. An expected failure is a `null` token or a `failed` or `conflict` result;
 * nothing here throws. It signs in anonymously only when Auth has no session and no error, this tab
 * has never seen the player's session (#882), and the player hasn't signed out (#1229, decision 4):
 * a sign-in saves a new player over the stored one, and an anonymous player has no way back.
 */
export function createSession(
	auth: AuthClient,
	{ redirectTo, marks }: SessionOptions,
): AccountSession {
	// Once this tab has held the player's session, or Auth reported one it couldn't refresh, a
	// missing session means Auth dropped it here; a reload decides whether to start a new farm.
	let hasPlayer = false;
	// Two callers at once share one read, so a first visit can't sign in twice.
	let inFlight: Promise<string | null> | null = null;

	const readToken = async (): Promise<string | null> => {
		const stored = await readStoredSession(auth);
		if (stored.kind === "session") {
			hasPlayer = true;
			// Google signed the player back in after a sign-out.
			marks.clear("signedOut");
			return stored.token;
		}

		if (stored.kind === "unreachable") {
			hasPlayer = true;
			return null;
		}

		if (hasPlayer || marks.has("signedOut")) return null;

		const token = readAccessToken(await auth.signInAnonymously());
		if (token !== null) hasPlayer = true;
		return token;
	};

	const google = { provider: "google", options: { redirectTo } } as const;

	const getAccessToken = async (): Promise<string | null> => {
		inFlight ??= readToken();
		try {
			return await inFlight;
		} finally {
			inFlight = null;
		}
	};

	return {
		getAccessToken,
		async refreshAccessToken() {
			return readAccessToken(await auth.refreshSession());
		},
		async readAccount() {
			const { data } = await auth.getSession();
			const user = data.session?.user;
			if (user === undefined) return { kind: marks.has("signedOut") ? "signedOut" : "anonymous" };

			return user.is_anonymous === false
				? { kind: "linked", email: user.email ?? null }
				: { kind: "anonymous" };
		},
		async linkGoogle() {
			marks.set("linking");
			const { error } = await auth.linkIdentity(google);
			if (error === null) return { kind: "redirecting" };

			marks.clear("linking");
			return { kind: isConflict(error) ? "conflict" : "failed" };
		},
		async signInWithGoogle() {
			const { error } = await auth.signInWithOAuth(google);
			return { kind: error === null ? "redirecting" : "failed" };
		},
		async finishGoogleReturn() {
			if (!marks.has("linking")) return { kind: "none" };

			marks.clear("linking");
			// auth-js reads the callback while it initialises and keeps its error only there.
			const { error } = await auth.initialize();
			// Auth links the account before it sends the browser back, so ask it, whatever the callback
			// says: the code may have expired after the link, and a Google account that is already this
			// player's own comes back as a conflict too. The link keeps the player's id, but the stored
			// session still says anonymous until this refresh.
			const refreshed = await auth.refreshSession();
			if (refreshed.data.session?.user.is_anonymous === false) return { kind: "linked" };

			if (error !== null) return { kind: isConflict(error) ? "conflict" : "failed" };

			// Still anonymous with no error is a link given up at Google: nothing to report.
			return { kind: refreshed.error === null ? "none" : "failed" };
		},
		async signOut() {
			const { error } = await auth.signOut({ scope: "local" });
			if (error !== null) return { kind: "failed" };

			marks.set("signedOut");
			hasPlayer = true;
			return { kind: "signedOut" };
		},
		async startNewFarm() {
			marks.clear("signedOut");
			hasPlayer = false;
			return await getAccessToken();
		},
	};
}

let browserSession: AccountSession | null = null;

/**
 * The one session of this tab, built on first use from the public Supabase variables. Throws when
 * one is missing, with a sentence that names it and no value (#684): a deploy without them is a
 * setup mistake, not a player's. The store logs it to the console and shows "Try again".
 */
export function getBrowserSession(): AccountSession {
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

	// PKCE keeps the code verifier in the browser that started the flow (#1229, decision 1; T11).
	const client = createClient(url, key, { auth: { flowType: "pkce" } });
	browserSession = createSession(client.auth, {
		redirectTo: window.location.origin,
		marks: browserMarks,
	});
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

/**
 * Whether Auth refused because the Google account already has a player (#1229, decision 2). The
 * API's error carries it as `code`; a callback's error, read from the URL, in `details.code`.
 */
function isConflict(error: Error): boolean {
	const { code, details } = error as { code?: unknown; details?: { code?: unknown } | null };
	return (code ?? details?.code) === "identity_already_exists";
}
