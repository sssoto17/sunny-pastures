// @vitest-environment jsdom
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";

import { createSession } from "../index";
import { fakeMarks } from "./marks";

// The return from Google against the installed auth-js, not a fake: Auth links the account before
// it sends the browser back, so the link can hold on the server while this page's own part of the
// return fails. Only `fetch` and the storage are fakes.

const url = "http://supabase.test";
const storageKey = "sb-test-auth-token";

function buildStoredSession(token: string, isAnonymous: boolean) {
	return {
		access_token: token,
		refresh_token: `${token}-refresh`,
		token_type: "bearer",
		expires_in: 3600,
		expires_at: Math.floor(Date.now() / 1000) + 3600,
		user: {
			id: "player",
			aud: "authenticated",
			role: "authenticated",
			is_anonymous: isAnonymous,
			...(isAnonymous ? {} : { email: "robin@example.com" }),
		},
	};
}

function respondJson(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

interface Callback {
	/** What Auth put in the URL it sent the browser back to. */
	readonly query: string;
	/** Whether Auth trades the callback's code for a session. */
	readonly isExchanged: boolean;
	/** Whether Auth holds the player as linked. */
	readonly isLinked: boolean;
}

/** The page Google sent the player back to, with the anonymous session it left still stored. */
function returnFromGoogle({ query, isExchanged, isLinked }: Callback) {
	window.history.replaceState(null, "", `/?${query}`);
	const storage = new Map<string, string>([
		[storageKey, JSON.stringify(buildStoredSession("before", true))],
		[`${storageKey}-code-verifier`, JSON.stringify("verifier")],
	]);
	const fetch = (input: RequestInfo | URL): Promise<Response> => {
		const { searchParams } = new URL(input instanceof Request ? input.url : input);
		const isRefresh = searchParams.get("grant_type") === "refresh_token";
		return Promise.resolve(
			isRefresh || isExchanged
				? respondJson(200, buildStoredSession("after", !isLinked))
				: respondJson(422, { code: "flow_state_expired", msg: "The flow state has expired." }),
		);
	};
	const client = createClient(url, "fake-publishable-key", {
		auth: {
			flowType: "pkce",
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
			autoRefreshToken: false,
		},
		global: { fetch },
	});
	return createSession(client.auth, { redirectTo: url, marks: fakeMarks("linking") });
}

const alreadyExists = "error=server_error&error_code=identity_already_exists&error_description=x";
const linked = { kind: "linked", email: "robin@example.com" };

describe("the return from Google over auth-js", () => {
	afterEach(() => {
		window.history.replaceState(null, "", "/");
	});

	it("reads the player as linked when the code is traded for a session", async () => {
		const session = returnFromGoogle({ query: "code=c", isExchanged: true, isLinked: true });
		expect(await session.finishGoogleReturn()).toEqual({ kind: "linked" });
		expect(await session.readAccount()).toEqual(linked);
	});

	it("reads the player as linked when Auth linked them but the code can't be traded", async () => {
		const session = returnFromGoogle({ query: "code=c", isExchanged: false, isLinked: true });
		expect(await session.finishGoogleReturn()).toEqual({ kind: "linked" });
		expect(await session.readAccount()).toEqual(linked);
	});

	it("reports no conflict when the Google account is already this player's own", async () => {
		const session = returnFromGoogle({ query: alreadyExists, isExchanged: false, isLinked: true });
		expect(await session.finishGoogleReturn()).toEqual({ kind: "linked" });
		expect(await session.readAccount()).toEqual(linked);
	});

	it("still reports a conflict when the Google account is another player's", async () => {
		const session = returnFromGoogle({ query: alreadyExists, isExchanged: false, isLinked: false });
		expect(await session.finishGoogleReturn()).toEqual({ kind: "conflict" });
		expect(await session.readAccount()).toEqual({ kind: "anonymous" });
	});

	it("reports a failure when the code can't be traded and Auth linked nothing", async () => {
		const session = returnFromGoogle({ query: "code=c", isExchanged: false, isLinked: false });
		expect(await session.finishGoogleReturn()).toEqual({ kind: "failed" });
	});
});
