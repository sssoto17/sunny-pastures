import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AccountSession, Account as Read, Redirect } from "@/client/session";
import { clientSim as sim } from "@/client/sim";
import { selectLevel } from "@/client/store";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";
import * as ui from "@/components/ui";

import { Account, type AccountView } from "../index";

// MUST-20.3 and 20.4 (#1248): the conflict Dialog, its "no actions, no warning" rule, and the
// signed-out card.

function fakeSession(
	back: "none" | "linked" | "conflict",
	isSignedOut = false,
	read?: Read["kind"],
) {
	const kind = read ?? (isSignedOut ? "signedOut" : "anonymous");
	return {
		getAccessToken: vi.fn(() => Promise.resolve("token")),
		refreshAccessToken: vi.fn(() => Promise.resolve("token")),
		finishGoogleReturn: vi.fn(() => Promise.resolve({ kind: back })),
		readAccount: vi.fn((): Promise<Read> =>
			Promise.resolve(kind === "linked" ? { kind, email: "robin@example.com" } : { kind }),
		),
		linkGoogle: vi.fn(() => Promise.resolve({ kind: "redirecting" as const })),
		signInWithGoogle: vi.fn(() => Promise.resolve({ kind: "redirecting" as const })),
		signOut: vi.fn((): ReturnType<AccountSession["signOut"]> =>
			Promise.resolve({ kind: "signedOut" }),
		),
		startNewFarm: vi.fn(() => Promise.resolve("anon-token")),
	} satisfies AccountSession;
}

/** Renders the account over a farm with some XP, `seq` actions behind it. */
async function setup(session: AccountSession, seq: number) {
	const store = createHeldStore({ ...sim.newFarm("farm-account"), xp: 100 });
	const { confirmed } = store.getState();
	if (confirmed !== null) store.setState({ confirmed: { ...confirmed, seq } });
	const user = userEvent.setup();
	renderWithStore(
		<Account getSession={() => session}>{(account) => <Game account={account} />}</Account>,
		store,
	);
	await act(() => Promise.resolve());
	return { user, store };
}

/** Stands in for the game: what it gets of the account, laid out where a test can press it. */
function Game({ account }: { readonly account: AccountView }) {
	const { hud } = account;
	return (
		<>
			{hud.kind === "none" && <p>No account</p>}
			{hud.kind === "reading" && <p>Reading the account</p>}
			{hud.kind === "linked" && <p>Linked</p>}
			{(hud.kind === "anonymous" || hud.kind === "linked") && (
				<button type="button" onClick={hud.onOpen}>
					Avatar
				</button>
			)}
			{hud.kind === "anonymous" && <section aria-label="Save note">{hud.keepFarm}</section>}
			<section aria-label="Name screen">{account.signIn}</section>
			{[2, 3, 4].map((level) => (
				<button
					key={level}
					type="button"
					onClick={() => {
						account.onLevelUpClose(level);
					}}
				>
					Close level-up at {level}
				</button>
			))}
		</>
	);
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

describe("the account dialog (#1249)", () => {
	it("offers an anonymous farm Continue with Google, with Google's mark, which links it", async () => {
		const session = fakeSession("none");
		const { user } = await setup(session, 4);
		await user.click(await screen.findByRole("button", { name: "Avatar" }));

		const dialog = screen.getByRole("dialog", { name: "Your account" });
		expect(dialog.textContent).toContain("Keep your farm on any device.");
		const google = within(dialog).getByRole("button", { name: "Continue with Google" });
		expect(google.querySelector("svg[aria-hidden]")).not.toBeNull();
		await user.click(google);
		expect(session.linkGoogle).toHaveBeenCalledTimes(1);
	});

	it("shows the conflict Dialog when the Google account is linked to another farm, and says when Google can't start", async () => {
		const toast = vi.spyOn(ui, "showToast");
		const session = fakeSession("none");
		const failed: Redirect = { kind: "failed" };
		const conflict: Redirect = { kind: "conflict" };
		session.linkGoogle.mockResolvedValueOnce(failed as never);
		session.linkGoogle.mockResolvedValueOnce(conflict as never);
		const { user } = await setup(session, 4);
		await user.click(await screen.findByRole("button", { name: "Avatar" }));

		await user.click(screen.getByRole("button", { name: "Continue with Google" }));
		expect(toast).toHaveBeenCalledWith(
			"Google sign-in couldn't start. Check your connection, then try again.",
			{ tone: "danger" },
		);
		await user.click(screen.getByRole("button", { name: "Continue with Google" }));
		expect(
			await screen.findByRole("dialog", { name: "That Google account already has a farm" }),
		).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "Your account" })).toBeNull();
	});

	it("tells a linked farm where it is saved, and signs out of this browser only", async () => {
		const session = fakeSession("none", false, "linked");
		const { user } = await setup(session, 4);
		expect(screen.getByText("Linked")).toBeTruthy();
		await user.click(screen.getByRole("button", { name: "Avatar" }));

		const dialog = screen.getByRole("dialog", { name: "Your account" });
		expect(dialog.textContent).toContain(
			"Saved to your Google account (robin@example.com). Sign in with Google in any browser to open it.",
		);
		expect(within(dialog).queryByRole("button", { name: "Continue with Google" })).toBeNull();
		await user.click(within(dialog).getByRole("button", { name: "Sign out of this browser" }));
		expect(session.signOut).toHaveBeenCalledTimes(1);
		expect(
			await screen.findByRole("dialog", { name: "You're signed out of this browser" }),
		).toBeTruthy();
		expect(screen.getByText("Reading the account")).toBeTruthy();
	});

	it("stays open and says so when signing out fails", async () => {
		const toast = vi.spyOn(ui, "showToast");
		const session = fakeSession("none", false, "linked");
		session.signOut.mockResolvedValueOnce({ kind: "failed" });
		const { user } = await setup(session, 4);
		await user.click(screen.getByRole("button", { name: "Avatar" }));
		await user.click(screen.getByRole("button", { name: "Sign out of this browser" }));

		expect(toast).toHaveBeenCalledWith(
			"Couldn't sign out. Check your connection, then try again.",
			{ tone: "danger" },
		);
		expect(screen.getByRole("dialog", { name: "Your account" })).toBeTruthy();
	});

	it.each(["anonymous", "linked"] as const)(
		"links to the privacy policy while the farm is %s (#1362)",
		async (kind) => {
			const { user } = await setup(fakeSession("none", false, kind), 4);
			await user.click(screen.getByRole("button", { name: "Avatar" }));

			const dialog = screen.getByRole("dialog", { name: "Your account" });
			const link = within(dialog).getByRole("link", { name: "privacy policy" });
			expect(link.getAttribute("href")).toBe("/privacy");
		},
	);

	it("says nothing of an email Auth didn't give", async () => {
		const session = fakeSession("none", false, "linked");
		session.readAccount.mockResolvedValueOnce({ kind: "linked", email: null });
		const { user } = await setup(session, 4);
		await user.click(screen.getByRole("button", { name: "Avatar" }));
		expect(screen.getByRole("dialog", { name: "Your account" }).textContent).toContain(
			"Saved to your Google account. Sign in with Google",
		);
	});
});

describe("the save note's and the name screen's Google buttons (#1249)", () => {
	it("give an anonymous farm Keep your farm and Already playing", async () => {
		const session = fakeSession("none");
		const { user } = await setup(session, 0);
		const note = screen.getByRole("region", { name: "Save note" });
		expect(note.textContent).toContain("Keep your farm on any device.");
		await user.click(within(note).getByRole("button", { name: "Continue with Google" }));
		expect(session.linkGoogle).toHaveBeenCalledTimes(1);

		const names = screen.getByRole("region", { name: "Name screen" });
		expect(names.textContent).toContain("Already playing?");
		const google = within(names).getByRole("button", { name: "Sign in with Google" });
		expect(google.querySelector("svg[aria-hidden]")).not.toBeNull();
		await user.click(google);
		expect(session.signInWithGoogle).toHaveBeenCalledTimes(1);
	});

	it("give a linked farm neither", async () => {
		await setup(fakeSession("none", false, "linked"), 4);
		expect(screen.getByRole("region", { name: "Name screen" }).textContent).toBe("");
		expect(screen.queryByRole("button", { name: "Sign in with Google" })).toBeNull();
	});
});

describe("the nudge (#1249)", () => {
	const nudge = { name: "Keep your farm?" };

	it("shows once, after the second level-up, with Continue with Google and Not now", async () => {
		localStorage.clear();
		const session = fakeSession("none");
		const { user } = await setup(session, 4);

		await user.click(screen.getByRole("button", { name: "Close level-up at 2" }));
		expect(screen.queryByRole("dialog", nudge)).toBeNull();

		await user.click(screen.getByRole("button", { name: "Close level-up at 3" }));
		const dialog = screen.getByRole("dialog", nudge);
		expect(dialog.textContent).toContain("Save it to a Google account to play in any browser.");
		await user.click(within(dialog).getByRole("button", { name: "Continue with Google" }));
		expect(session.linkGoogle).toHaveBeenCalledTimes(1);
	});

	it("never shows again after Not now, even on a later visit", async () => {
		localStorage.clear();
		const { user } = await setup(fakeSession("none"), 4);
		await user.click(screen.getByRole("button", { name: "Close level-up at 3" }));
		await user.click(screen.getByRole("button", { name: "Not now" }));
		expect(screen.queryByRole("dialog", nudge)).toBeNull();

		await user.click(screen.getByRole("button", { name: "Close level-up at 4" }));
		expect(screen.queryByRole("dialog", nudge)).toBeNull();

		cleanup();
		const later = await setup(fakeSession("none"), 4);
		await later.user.click(screen.getByRole("button", { name: "Close level-up at 4" }));
		expect(screen.queryByRole("dialog", nudge)).toBeNull();
	});

	it("never covers a dialog that is open, such as the conflict Dialog after a Google return", async () => {
		localStorage.clear();
		await setup(fakeSession("conflict"), 4);
		await screen.findByRole("dialog", { name: "That Google account already has a farm" });

		// A click event alone: a press outside the modal would close it.
		act(() => {
			fireEvent.click(screen.getByRole("button", { name: "Close level-up at 3", hidden: true }));
		});
		expect(screen.queryByRole("dialog", nudge)).toBeNull();
		expect(
			screen.getByRole("dialog", { name: "That Google account already has a farm" }),
		).toBeTruthy();
	});

	it("never shows for a linked player", async () => {
		localStorage.clear();
		const { user } = await setup(fakeSession("none", false, "linked"), 4);
		await user.click(screen.getByRole("button", { name: "Close level-up at 3" }));
		expect(screen.queryByRole("dialog", nudge)).toBeNull();
	});
});

describe("a game with no account", () => {
	it("gets none, and a level-up brings no nudge", async () => {
		localStorage.clear();
		const user = userEvent.setup();
		renderWithStore(
			<Account getSession={null}>{(account) => <Game account={account} />}</Account>,
			createHeldStore(sim.newFarm("farm-none")),
		);
		await user.click(screen.getByRole("button", { name: "Close level-up at 3" }));
		expect(screen.getByText("No account")).toBeTruthy();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("gets none when the game isn't configured", async () => {
		renderWithStore(
			<Account
				getSession={() => {
					throw new Error("The game isn't configured.");
				}}
			>
				{(account) => <Game account={account} />}
			</Account>,
			createHeldStore(sim.newFarm("farm-unconfigured")),
		);
		expect(await screen.findByText("No account")).toBeTruthy();
	});
});
