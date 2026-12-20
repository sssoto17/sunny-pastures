import { describe, expect, it, vi } from "vitest";

import { createSession, type AuthClient } from "../index";
import { fakeMarks } from "./marks";

// MUST-20, decided in #1229: signing out of this browser, and the account state, over a fake auth
// client.

interface FakeUser {
	readonly is_anonymous: boolean;
	readonly email?: string;
}

function wrap(token: string | null, user: FakeUser = { is_anonymous: true }) {
	return {
		data: { session: token === null ? null : { access_token: token, user } },
		error: null,
	};
}

/** An auth error as auth-js gives it, by its code. */
function authError(code: string) {
	return Object.assign(new Error("A fake auth error."), { code });
}

function fakeAuth(stored: string | null, user?: FakeUser) {
	const auth = {
		getSession: vi.fn(() => Promise.resolve(wrap(stored, user))),
		signInAnonymously: vi.fn(() => Promise.resolve(wrap("anon-token"))),
		refreshSession: vi.fn(() => Promise.resolve(wrap("fresh", { is_anonymous: false }))),
		signOut: vi.fn(() => Promise.resolve({ error: null as Error | null })),
	};
	return auth;
}

function build(auth: ReturnType<typeof fakeAuth>, marks = fakeMarks()) {
	return createSession(auth as unknown as AuthClient, { marks });
}

describe("signing out of this browser", () => {
	it("signs out with scope local and doesn't sign in anonymously afterwards", async () => {
		const auth = fakeAuth("linked", { is_anonymous: false, email: "a@b.test" });
		const marks = fakeMarks();
		const session = build(auth, marks);
		expect(await session.signOut()).toEqual({ kind: "signedOut" });
		expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });

		auth.getSession.mockResolvedValue(wrap(null));
		expect(await session.getAccessToken()).toBeNull();
		expect(await session.readAccount()).toEqual({ kind: "signedOut" });
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("stays signed out after a reload, in a new session over the same marks", async () => {
		const auth = fakeAuth(null);
		expect(await build(auth, fakeMarks("signedOut")).getAccessToken()).toBeNull();
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("starts a new anonymous farm only when asked", async () => {
		const auth = fakeAuth(null);
		const marks = fakeMarks("signedOut");
		expect(await build(auth, marks).startNewFarm()).toBe("anon-token");
		expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
		expect(marks.held.has("signedOut")).toBe(false);
	});

	it("starts a new farm in the same tab that signed out", async () => {
		const auth = fakeAuth("linked", { is_anonymous: false, email: "a@b.test" });
		const session = build(auth);
		expect(await session.signOut()).toEqual({ kind: "signedOut" });

		auth.getSession.mockResolvedValue(wrap(null));
		expect(await session.startNewFarm()).toBe("anon-token");
		expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
	});

	it("stays signed out in this tab when the browser keeps no marks", async () => {
		const auth = fakeAuth("linked", { is_anonymous: false, email: "a@b.test" });
		// Blocked storage: a write keeps nothing, so every read finds no mark.
		const blocked = { ...fakeMarks(), has: () => false };
		const session = build(auth, blocked);
		expect(await session.signOut()).toEqual({ kind: "signedOut" });

		auth.getSession.mockResolvedValue(wrap(null));
		expect(await session.getAccessToken()).toBeNull();
		expect(auth.signInAnonymously).not.toHaveBeenCalled();
	});

	it("forgets the signed-out mark once Google signs the player back in", async () => {
		const auth = fakeAuth("google", { is_anonymous: false, email: "a@b.test" });
		const marks = fakeMarks("signedOut");
		expect(await build(auth, marks).getAccessToken()).toBe("google");
		expect(marks.held.has("signedOut")).toBe(false);
	});

	it("returns failed when Auth can't sign out", async () => {
		const auth = fakeAuth("linked");
		auth.signOut.mockResolvedValueOnce({ error: authError("unexpected") });
		const marks = fakeMarks();
		expect(await build(auth, marks).signOut()).toEqual({ kind: "failed" });
		expect(marks.held.has("signedOut")).toBe(false);
	});
});

describe("the account state", () => {
	it("reads an anonymous player", async () => {
		expect(await build(fakeAuth("anon")).readAccount()).toEqual({ kind: "anonymous" });
	});

	it("reads a linked player with their email", async () => {
		const auth = fakeAuth("linked", { is_anonymous: false, email: "a@b.test" });
		expect(await build(auth).readAccount()).toEqual({ kind: "linked", email: "a@b.test" });
	});
});
