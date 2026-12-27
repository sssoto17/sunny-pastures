import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { clientSim as sim } from "@/client/sim";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";

import { NamePrompt } from "../index";

describe("NamePrompt", () => {
	it("shows the account's way back to a linked farm under the form (#1249)", () => {
		renderWithStore(
			<NamePrompt signIn={<button type="button">Sign in with Google</button>} />,
			createHeldStore(sim.newFarm("farm-name")),
		);

		const dialog = screen.getByRole("dialog", { name: "What should we call you?" });
		expect(within(dialog).getByRole("button", { name: "Sign in with Google" })).toBeTruthy();
		expect(within(dialog).getByRole("button", { name: "Start farming" })).toBeTruthy();
	});
});
