import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentRulesVersion } from "@sunny-pastures/sim";

import type { Api, LoadResult, NameResult } from "@/client/api";
import { clientSim as sim } from "@/client/sim";
import { createFarmStore } from "@/client/store";
import { renderWithStore } from "@/client/store/tests/held";

import Game from "../index";

const farm = {
	seq: 0,
	at: 1_000,
	state: sim.newFarm("farm-name"),
	rulesVersion: currentRulesVersion,
};

/** Renders the game over an API that loads `farm` with `name`, and answers names with `named`. */
function setup(name: string | null, named: (name: string) => Promise<NameResult>) {
	const load: LoadResult = { ok: true, farm, name };
	const setName = vi.fn(named);
	const api: Api = {
		loadFarm: () => Promise.resolve(load),
		sendAction: () => Promise.reject(new Error("The name tests send no action.")),
		setName,
	};
	renderWithStore(<Game />, createFarmStore({ api }));
	return { setName, user: userEvent.setup() };
}

const kept = (name: string): Promise<NameResult> =>
	Promise.resolve({ ok: true, name: name.trim() });

describe("the name prompt (MUST-09.5, MUST-09.1, MUST-09.2; #872)", () => {
	afterEach(() => {
		// The level-up dialog reads the Level last shown from the browser.
		localStorage.clear();
	});

	it("asks a first visit for a name before the farm, then opens the farm", async () => {
		const { setName, user } = setup(null, kept);

		const dialog = await screen.findByRole("dialog", { name: "What should we call you?" });
		expect(screen.queryByRole("group", { name: "Farm map" })).toBeNull();
		// It asks for nothing else (MUST-09.1): one field, one button, and no way around it.
		expect(screen.getAllByRole("textbox")).toHaveLength(1);
		expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();

		await user.type(screen.getByRole("textbox", { name: "Your name" }), "  Clover ");
		await user.click(screen.getByRole("button", { name: "Start farming" }));

		expect(setName).toHaveBeenCalledExactlyOnceWith("  Clover ");
		expect(await screen.findByRole("group", { name: "Farm map" })).toBeTruthy();
		expect(dialog.isConnected).toBe(false);
	});

	it("opens a return visit's farm without asking (MUST-09.2)", async () => {
		const { setName } = setup("Clover", kept);

		expect(await screen.findByRole("group", { name: "Farm map" })).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "What should we call you?" })).toBeNull();
		expect(setName).not.toHaveBeenCalled();
	});

	it("keeps the button off, and says why, while the name is blank", async () => {
		const { setName, user } = setup(null, kept);

		const button = await screen.findByRole("button", { name: "Start farming" });
		expect(button.hasAttribute("disabled")).toBe(true);
		expect(screen.getByText("Type a name to start.")).toBeTruthy();

		await user.type(screen.getByRole("textbox", { name: "Your name" }), "   {Enter}");

		expect(setName).not.toHaveBeenCalled();
	});

	it("sends the name on Enter, shows the server's reason when it is refused, and asks again", async () => {
		const reason = "A name must be 1 to 24 characters, with no control characters.";
		const { setName, user } = setup(null, () =>
			Promise.resolve({ ok: false, error: "bad_request", message: reason, retryAfterMs: null }),
		);

		await user.type(await screen.findByRole("textbox", { name: "Your name" }), "Sam{Enter}");

		expect(setName).toHaveBeenCalledExactlyOnceWith("Sam");
		expect((await screen.findByRole("alert")).textContent).toBe(reason);
		expect(screen.getByRole("dialog", { name: "What should we call you?" })).toBeTruthy();
		expect(screen.queryByRole("group", { name: "Farm map" })).toBeNull();
	});
});
