import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Account, AccountSession, Redirect } from "@/client/session";
import { newEnvelope } from "@/client/store/tests/fakeApi";

import Game from "../index";

// The page after "Sign out of this browser" (MUST-20.4, #1537), over the real store and API client:
// only the session and `fetch` are fakes, and the session gives a token as the real one does.

const browser = vi.hoisted((): { session: unknown } => ({ session: null }));
vi.mock("@/client/session", () => ({ getBrowserSession: () => browser.session }));

const card = { name: "You're signed out of this browser" };
const map = { name: "Farm map", hidden: true };

function fakeSession(account: Account) {
	let token = account.kind === "signedOut" ? null : "old-player";
	const session = {
		getAccessToken: () => Promise.resolve(token),
		refreshAccessToken: () => Promise.resolve(token),
		readAccount: () => Promise.resolve(account),
		finishGoogleReturn: () => Promise.resolve({ kind: "none" }),
		linkGoogle: vi.fn(() => Promise.resolve<Redirect>({ kind: "redirecting" })),
		signInWithGoogle: vi.fn(() => Promise.resolve<Redirect>({ kind: "redirecting" })),
		signOut: vi.fn((): ReturnType<AccountSession["signOut"]> => {
			token = null;
			return Promise.resolve({ kind: "signedOut" });
		}),
		startNewFarm: () => {
			token = "new-player";
			return Promise.resolve(token);
		},
	} satisfies AccountSession;
	browser.session = session;
	return session;
}

async function signOut() {
	const user = userEvent.setup();
	await user.click(await screen.findByRole("button", { name: /Your account/ }));
	await user.click(await screen.findByRole("button", { name: "Sign out of this browser" }));
	return user;
}

describe("the game after signing out (#1537)", () => {
	beforeEach(() => {
		localStorage.setItem("sunny-pastures:save-note-shown", "1");
		// The old player has a name; the new one hasn't picked theirs yet.
		vi.stubGlobal("fetch", (_path: string, { headers }: { headers: Headers }) => {
			const isOld = headers.get("Authorization") === "Bearer old-player";
			const player = { name: isOld ? "Clover" : null };
			return Promise.resolve(Response.json({ farm: newEnvelope(Date.now()), player }));
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	const linked: Account = { kind: "linked", email: "robin@example.com" };

	it("shows the card with nothing of the farm behind it, not even for a screen reader", async () => {
		fakeSession(linked);
		render(<Game />);
		expect(await screen.findByRole("group", map)).toBeTruthy();
		expect(document.body.textContent).toContain("Clover");

		await signOut();

		expect(await screen.findByRole("dialog", card)).toBeTruthy();
		expect(screen.queryByRole("group", map)).toBeNull();
		await waitFor(() => {
			expect(document.body.textContent).not.toMatch(/Clover|robin@example|XP|Loading/);
		});
	});

	it("shows the card with no error behind it when the page is reloaded", async () => {
		fakeSession({ kind: "signedOut" });
		render(<Game />);

		expect(await screen.findByRole("dialog", card)).toBeTruthy();
		expect(screen.queryByRole("alert", { hidden: true })).toBeNull();
		expect(screen.queryByRole("button", { name: "Try again", hidden: true })).toBeNull();
	});

	it("opens a new farm, whose player has no name yet, with Start a new farm", async () => {
		fakeSession(linked);
		render(<Game />);
		const user = await signOut();
		await user.click(await screen.findByRole("button", { name: "Start a new farm" }));

		expect(await screen.findByRole("dialog", { name: "What should we call you?" })).toBeTruthy();
		expect(screen.queryByRole("dialog", card)).toBeNull();
	});

	it("goes to Google with Sign in with Google, and says so when it can't", async () => {
		const session = fakeSession(linked);
		session.signInWithGoogle.mockResolvedValueOnce({ kind: "failed" });
		render(<Game />);
		const user = await signOut();
		await user.click(await screen.findByRole("button", { name: "Sign in with Google" }));

		expect(session.signInWithGoogle).toHaveBeenCalledTimes(1);
		expect(await screen.findByText(/Google sign-in couldn't start/)).toBeTruthy();
	});

	it("keeps the farm when signing out fails", async () => {
		const session = fakeSession(linked);
		session.signOut.mockResolvedValueOnce({ kind: "failed" });
		render(<Game />);
		await signOut();

		expect(await screen.findByText(/Couldn't sign out/)).toBeTruthy();
		expect(screen.getByRole("group", map)).toBeTruthy();
		expect(screen.queryByRole("dialog", card)).toBeNull();
	});
});
