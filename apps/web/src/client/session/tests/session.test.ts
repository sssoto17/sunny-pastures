import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSession, getBrowserSession, type AuthClient, type Session } from "../index";
import { fakeMarks } from "./marks";

type Auth = AuthClient;

/** Session options with no marks set, as on a first visit. */
const options = () => ({ redirectTo: "https://farm.test", marks: fakeMarks() });

function fakeAuth(
	stored: string | null,
	anonymous: string | null = "anon-token",
	refreshed: string | null = "fresh",
) {
	const wrap = (token: string | null) => ({
		data: { session: token === null ? null : { access_token: token } },
		error: null,
	});
	const auth = {
		getSession: vi.fn(() => Promise.resolve(wrap(stored))),
		signInAnonymously: vi.fn(() => Promise.resolve(wrap(anonymous))),
		refreshSession: vi.fn(() => Promise.resolve(wrap(refreshed))),
	};
	return { auth, typed: auth as unknown as Auth };
}

describe("the session", () => {
	it("signs in anonymously when there is no session", async () => {
		const { auth, typed } = fakeAuth(null);
		expect(await createSession(typed, options()).getAccessToken()).toBe("anon-token");
		expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
	});

	it("reuses the stored session without signing in", async () => {
		const { auth, typed } = fakeAuth("stored");
		const session = createSession(typed, options());
		expect(await session.getAccessToken()).toBe("stored");
		expect(await session.getAccessToken()).toBe("stored");
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("returns null when anonymous sign-in gives no session", async () => {
		const { typed } = fakeAuth(null, null);
		expect(await createSession(typed, options()).getAccessToken()).toBeNull();
	});

	it("forces a refresh on request", async () => {
		const { auth, typed } = fakeAuth("stored");
		expect(await createSession(typed, options()).refreshAccessToken()).toBe("fresh");
		expect(auth.refreshSession).toHaveBeenCalledTimes(1);
	});

	it("returns null when the refresh gives no session", async () => {
		const { typed } = fakeAuth("stored", "x", null);
		expect(await createSession(typed, options()).refreshAccessToken()).toBeNull();
	});
});

describe("when the session signs in (#882)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	/** What `getSession` gives when the stored session expired and its refresh failed. */
	const failedRefresh = { data: { session: null }, error: new Error("A fake refresh failure.") };

	/** An auth client whose first `failures` reads of the session fail, then give `stored`. */
	function fakeFailingAuth(stored: string | null, failures: number) {
		const fake = fakeAuth(stored);
		for (let i = 0; i < failures; i += 1) {
			fake.auth.getSession.mockResolvedValueOnce(failedRefresh as never);
		}
		return {
			...fake,
			session: createSession(fake.typed, options()),
		};
	}

	/** Asks for a token and lets every retry's wait pass. */
	async function readToken(session: Session): Promise<string | null> {
		const token = session.getAccessToken();
		await vi.runAllTimersAsync();
		return await token;
	}

	it("does not sign in anonymously when getSession reports an error", async () => {
		const { auth, session } = fakeFailingAuth("stored", 0);
		auth.getSession.mockResolvedValue(failedRefresh as never);

		expect(await readToken(session)).toBeNull();
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("asks Auth 4 times, 3.5 s apart in all, before it gives up", async () => {
		const { auth, session } = fakeFailingAuth("stored", 4);

		const token = session.getAccessToken();
		await vi.advanceTimersByTimeAsync(3_499);
		expect(auth.getSession).toHaveBeenCalledTimes(3);
		await vi.advanceTimersByTimeAsync(1);

		expect(await token).toBeNull();
		expect(auth.getSession).toHaveBeenCalledTimes(4);
	});

	it("gives the stored token when a retry's refresh works", async () => {
		const { auth, session } = fakeFailingAuth("stored", 1);

		expect(await readToken(session)).toBe("stored");
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("gives the old player's token when a later refresh works", async () => {
		const { auth, session } = fakeFailingAuth("old-player", 4);

		expect(await readToken(session)).toBeNull();
		expect(await readToken(session)).toBe("old-player");
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("does not sign in once this tab has seen the player, even if Auth then has no session", async () => {
		const { auth, session } = fakeFailingAuth(null, 4);

		expect(await readToken(session)).toBeNull();
		expect(await readToken(session)).toBeNull();
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("signs in once when a first visit asks for two tokens at once", async () => {
		const { auth, session } = fakeFailingAuth(null, 0);

		const tokens = await Promise.all([session.getAccessToken(), session.getAccessToken()]);

		expect(tokens).toEqual(["anon-token", "anon-token"]);
		expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
	});

	it("does not sign in again after its own sign-in, if Auth then has no session", async () => {
		const { auth, session } = fakeFailingAuth(null, 0);

		expect(await readToken(session)).toBe("anon-token");
		expect(await readToken(session)).toBeNull();
		expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
	});
});

describe("the browser session", () => {
	// Obviously fake values: the test checks they never reach the message.
	const url = "http://supabase.test";
	const key = "fake-publishable-key";

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	/** The message `getBrowserSession` throws with these variables; "" for a missing one. */
	function readConfigError(env: { url: string; key: string }): string {
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.url);
		vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", env.key);
		try {
			getBrowserSession();
		} catch (thrown) {
			return thrown instanceof Error ? thrown.message : String(thrown);
		}
		throw new Error("getBrowserSession did not throw.");
	}

	it("names the missing URL, and prints no value (#684)", () => {
		const message = readConfigError({ url: "", key });
		expect(message).toBe(
			"The game isn't configured: the Supabase URL (NEXT_PUBLIC_SUPABASE_URL) is missing.",
		);
		expect(message).not.toContain(key);
	});

	it("names the missing publishable key, and prints no value (#684)", () => {
		const message = readConfigError({ url, key: "" });
		expect(message).toBe(
			"The game isn't configured: the Supabase publishable key " +
				"(NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) is missing.",
		);
		expect(message).not.toContain(url);
	});

	it("names both when both are missing, or only blank (#684)", () => {
		expect(readConfigError({ url: " ", key: "" })).toBe(
			"The game isn't configured: the Supabase URL (NEXT_PUBLIC_SUPABASE_URL) and " +
				"publishable key (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) are missing.",
		);
	});
});
