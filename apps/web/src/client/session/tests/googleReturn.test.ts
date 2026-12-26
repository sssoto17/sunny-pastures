// @vitest-environment jsdom
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";

import { buildStorage } from "@/client/mark/tests/storage";

import { createSession } from "../index";
import { authUrl, buildStoredSession, respondJson, storageKey } from "./authServer";
import { fakeMarks } from "./marks";

// The return from Google against the installed auth-js, not a fake: Auth links the account before
// it sends the browser back, so the link can hold on the server while this page's own part of the
// return fails. Only `fetch` and the storage are fakes.

/** The stored session of `player`, linked to Google or still anonymous. */
function buildSession(isLinked: boolean) {
	const user = isLinked ? { is_anonymous: false, email: "robin@example.com" } : {};
	return buildStoredSession("player", Date.now() + 3_600_000, user);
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
		[storageKey, JSON.stringify(buildSession(false))],
		[`${storageKey}-code-verifier`, JSON.stringify("verifier")],
	]);
	const fetch = (input: RequestInfo | URL): Promise<Response> => {
		const { searchParams } = new URL(input instanceof Request ? input.url : input);
		const isRefresh = searchParams.get("grant_type") === "refresh_token";
		return Promise.resolve(
			isRefresh || isExchanged
				? respondJson(200, buildSession(isLinked))
				: respondJson(422, { code: "flow_state_expired", msg: "The flow state has expired." }),
		);
	};
	const client = createClient(authUrl, "fake-publishable-key", {
		auth: {
			flowType: "pkce",
			storageKey,
			storage: buildStorage(storage),
			autoRefreshToken: false,
		},
		global: { fetch },
	});
	return createSession(client.auth, { redirectTo: authUrl, marks: fakeMarks("linking") });
}

const alreadyExists = "error=server_error&error_code=identity_already_exists&error_description=x";

describe("the return from Google over auth-js", () => {
	afterEach(() => {
		window.history.replaceState(null, "", "/");
	});

	it.each([
		["the code is traded for a session", "code=c", true],
		["Auth linked them but the code can't be traded", "code=c", false],
		["Auth says the Google account, their own, is already linked", alreadyExists, false],
	])("reads the player as linked when %s", async (_case, query, isExchanged) => {
		const session = returnFromGoogle({ query, isExchanged, isLinked: true });
		expect(await session.finishGoogleReturn()).toEqual({ kind: "linked" });
		expect(await session.readAccount()).toEqual({ kind: "linked", email: "robin@example.com" });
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
