import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createSession } from "../index";

// #882 against the installed auth-js, not a fake: a stored session whose access token has expired
// and whose refresh fails makes `getSession()` return `{ session: null, error }` while the session
// stays in storage (`GoTrueClient.__loadSession`). Only `fetch` and the storage are fakes.

const url = "http://supabase.test";
const storageKey = "sb-test-auth-token";
const start = 1_800_000_000_000;

/** A session as auth-js stores it, for `user`, expiring at `expiresAt` (ms). */
function storedSession(user: string, expiresAt: number) {
	return {
		access_token: `${user}-access`,
		refresh_token: `${user}-refresh`,
		token_type: "bearer",
		expires_in: 3600,
		expires_at: Math.floor(expiresAt / 1000),
		user: { id: user, aud: "authenticated", role: "authenticated", is_anonymous: true },
	};
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

/**
 * The real client over a fake Auth server, with the old player's expired session stored, or nothing
 * stored when `refresh` is null. `refresh` answers each refresh request.
 */
function setup(refresh: (() => Response) | null) {
	const storage = new Map<string, string>();
	if (refresh !== null) {
		storage.set(storageKey, JSON.stringify(storedSession("old-player", start - 60_000)));
	}
	const signUps: string[] = [];

	const fetch = (input: RequestInfo | URL): Promise<Response> => {
		const path = new URL(input instanceof Request ? input.url : input).pathname;
		if (path === "/auth/v1/token" && refresh !== null) return Promise.resolve(refresh());
		if (path === "/auth/v1/signup") {
			signUps.push(path);
			return Promise.resolve(json(200, storedSession("new-player", start + 3_600_000)));
		}
		return Promise.resolve(json(404, { msg: "Not found" }));
	};

	const client = createClient(url, "fake-publishable-key", {
		auth: {
			storageKey,
			storage: {
				getItem: (key) => storage.get(key) ?? null,
				setItem: (key, value) => {
					storage.set(key, value);
				},
				removeItem: (key) => {
					storage.delete(key);
				},
			},
			persistSession: true,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
		global: { fetch },
	});
	return { session: createSession(client.auth), signUps };
}

describe("the session over auth-js (#882)", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("keeps the old player through a failed refresh, and gives their token once one works", async () => {
		vi.useFakeTimers({ now: start });
		let isAuthDown = true;
		const { session, signUps } = setup(() =>
			isAuthDown
				? json(503, { msg: "Service unavailable" })
				: json(200, storedSession("old-player", Date.now() + 3_600_000)),
		);

		const first = session.getAccessToken();
		await vi.runAllTimersAsync();
		expect(await first).toBeNull();
		expect(signUps).toEqual([]);

		// auth-js answers a failed refresh of the same token from a cache for 60 s.
		isAuthDown = false;
		vi.advanceTimersByTime(61_000);
		const later = session.getAccessToken();
		await vi.runAllTimersAsync();

		expect(await later).toBe("old-player-access");
		expect(signUps).toEqual([]);
	});

	it("signs in anonymously on a true first visit: nothing stored and no error", async () => {
		vi.useFakeTimers({ now: start });
		const { session, signUps } = setup(null);

		const token = session.getAccessToken();
		await vi.runAllTimersAsync();

		expect(await token).toBe("new-player-access");
		expect(signUps).toHaveLength(1);
	});
});
