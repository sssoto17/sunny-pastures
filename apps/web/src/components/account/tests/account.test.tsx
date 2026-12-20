import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AccountSession, Redirect } from "@/client/session";
import { clientSim as sim } from "@/client/sim";
import { selectLevel } from "@/client/store";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";
import * as ui from "@/components/ui";

import { Account } from "../index";

// MUST-20.3 and 20.4 (#1248): the conflict Dialog, its "no actions, no warning" rule, and the
// signed-out card.

function fakeSession(back: "none" | "linked" | "conflict", isSignedOut = false) {
	return {
		getAccessToken: vi.fn(() => Promise.resolve("token")),
		refreshAccessToken: vi.fn(() => Promise.resolve("token")),
		finishGoogleReturn: vi.fn(() => Promise.resolve({ kind: back })),
		readAccount: vi.fn(() =>
			Promise.resolve(
				isSignedOut ? { kind: "signedOut" as const } : { kind: "anonymous" as const },
			),
		),
		linkGoogle: vi.fn(() => Promise.resolve({ kind: "redirecting" as const })),
		signInWithGoogle: vi.fn(() => Promise.resolve({ kind: "redirecting" as const })),
		signOut: vi.fn(() => Promise.resolve({ kind: "signedOut" as const })),
		startNewFarm: vi.fn(() => Promise.resolve("anon-token")),
	} satisfies AccountSession;
}

/** Renders the account over a farm with some XP, `seq` actions behind it. */
async function setup(session: AccountSession, seq: number) {
	const store = createHeldStore({ ...sim.newFarm("farm-account"), xp: 100 });
	const { confirmed } = store.getState();
	if (confirmed !== null) store.setState({ confirmed: { ...confirmed, seq } });
	const user = userEvent.setup();
	renderWithStore(<Account getSession={() => session} />, store);
	await act(() => Promise.resolve());
	return { user, store };
}

describe("the conflict Dialog", () => {
	it("warns that this browser's farm and its Level will be lost", async () => {
		const { store } = await setup(fakeSession("conflict"), 4);
		const dialog = await screen.findByRole("dialog", {
			name: "That Google account already has a farm",
		});
		const level = String(selectLevel(store.getState()));
		expect(dialog.textContent).toContain(
			`Open it? The farm in this browser (Level ${level}) will be lost.`,
		);
		expect(screen.getByRole("button", { name: "Open my farm" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Keep this one" })).toBeTruthy();
	});

	it("gives no warning when this browser's farm has no actions yet", async () => {
		await setup(fakeSession("conflict"), 0);
		const dialog = await screen.findByRole("dialog");
		expect(dialog.textContent).toContain("Open it?");
		expect(dialog.textContent).not.toContain("will be lost");
	});

	it("opens the Google farm with Open my farm, and closes with Keep this one", async () => {
		const session = fakeSession("conflict");
		const { user } = await setup(session, 4);
		await user.click(await screen.findByRole("button", { name: "Open my farm" }));
		expect(session.signInWithGoogle).toHaveBeenCalledTimes(1);

		await user.click(screen.getByRole("button", { name: "Keep this one" }));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("doesn't show without a conflict", async () => {
		await setup(fakeSession("linked"), 4);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("the signed-out card", () => {
	it("offers Sign in with Google, with Google's mark, and Start a new farm", async () => {
		const session = fakeSession("none", true);
		const { user } = await setup(session, 4);
		await screen.findByRole("dialog", { name: "You're signed out of this browser" });

		const google = screen.getByRole("button", { name: "Sign in with Google" });
		expect(google.querySelector("svg[aria-hidden]")).not.toBeNull();
		await user.click(google);
		expect(session.signInWithGoogle).toHaveBeenCalledTimes(1);
		expect(session.startNewFarm).not.toHaveBeenCalled();
	});

	it("says so when Google sign-in can't start", async () => {
		const toast = vi.spyOn(ui, "showToast");
		const session = fakeSession("none", true);
		const failed: Redirect = { kind: "failed" };
		session.signInWithGoogle.mockResolvedValueOnce(failed as never);
		const { user } = await setup(session, 4);
		await user.click(await screen.findByRole("button", { name: "Sign in with Google" }));
		expect(toast).toHaveBeenCalledWith(
			"Google sign-in couldn't start. Check your connection, then try again.",
			{ tone: "danger" },
		);
	});

	it("signs in anonymously only through Start a new farm", async () => {
		const session = fakeSession("none", true);
		const { user, store } = await setup(session, 4);
		const retry = vi.fn(() => Promise.resolve());
		act(() => {
			store.setState({ retry });
		});
		await user.click(await screen.findByRole("button", { name: "Start a new farm" }));
		expect(session.startNewFarm).toHaveBeenCalledTimes(1);
		expect(retry).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
