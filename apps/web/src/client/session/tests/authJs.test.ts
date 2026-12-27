import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildStorage } from "@/client/mark/tests/storage";

import { createSession } from "../index";
import { authUrl, buildStoredSession, respondJson, storageKey } from "./authServer";
import { fakeMarks } from "./marks";

// #882 against the installed auth-js, not a fake: a stored session whose access token has expired
// and whose refresh fails makes `getSession()` return `{ session: null, error }` while the session
// stays in storage (`GoTrueClient.__loadSession`). Only `fetch` and the storage are fakes.

const start = 1_800_000_000_000;

/**
 * The real client over a fake Auth server, with the old player's session stored, expiring at
 * `expiresAt` (expired by default), or nothing stored when `refresh` is null. `refresh` answers each
 * refresh request.
 */
function setup(refresh: (() => Response) | null, expiresAt = start - 60_000) {
	const storage = new Map<string, string>();
	if (refresh !== null) {
		storage.set(storageKey, JSON.stringify(buildStoredSession("old-player", expiresAt)));
	}
	const signUps: string[] = [];

	const fetch = (input: RequestInfo | URL): Promise<Response> => {
		const path = new URL(input instanceof Request ? input.url : input).pathname;
		if (path === "/auth/v1/token" && refresh !== null) return Promise.resolve(refresh());
		if (path === "/auth/v1/signup") {
			signUps.push(path);
			return Promise.resolve(respondJson(200, buildStoredSession("new-player", start + 3_600_000)));
		}
		return Promise.resolve(respondJson(404, { msg: "Not found" }));
	};

	const client = createClient(authUrl, "fake-publishable-key", {
		auth: {
			storageKey,
			storage: buildStorage(storage),
			persistSession: true,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
		global: { fetch },
	});
	return {
		session: createSession(client.auth, {
			redirectTo: authUrl,
			marks: fakeMarks(),
		}),
		signUps,
	};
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
				? respondJson(503, { msg: "Service unavailable" })
				: respondJson(200, buildStoredSession("old-player", Date.now() + 3_600_000)),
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

	/** A refresh Auth refuses for good: auth-js removes the expired session from storage. */
	const rejected = () =>
		respondJson(400, { error: "invalid_grant", error_description: "Invalid Refresh Token" });

	it("starts no new farm in a tab that held the player when Auth then rejects the refresh", async () => {
		vi.useFakeTimers({ now: start });
		const { session, signUps } = setup(rejected, start + 600_000);
		expect(await session.getAccessToken()).toBe("old-player-access");

		vi.setSystemTime(start + 700_000);
		const after = session.getAccessToken();
		await vi.runAllTimersAsync();

		expect(await after).toBeNull();
		expect(signUps).toEqual([]);
	});

	// Recorded for the admin (#882, "Decisions to approve"): auth-js 2.119.2 refreshes while it
	// starts and removes the session on a 4xx, before this module asks. Nothing is stored by then,
	// so the session can't tell this load from a first visit.
	it("starts a new farm on a load whose refresh Auth rejects, as auth-js has dropped the session", async () => {
		vi.useFakeTimers({ now: start });
		const { session, signUps } = setup(rejected);

		const token = session.getAccessToken();
		await vi.runAllTimersAsync();

		expect(await token).toBe("new-player-access");
		expect(signUps).toHaveLength(1);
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
