import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { setUpServedArt } from "@/client/sprites/tests/servedArt";
import { createFarmStore } from "@/client/store";
import { createFakeApi } from "@/client/store/tests/fakeApi";
import { renderWithStore } from "@/client/store/tests/held";

import { PlayerPanel } from "../meters";

/** Renders the panel and returns its XP meter. */
function renderPanel(): HTMLElement {
	renderWithStore(
		<PlayerPanel name="Clover" progress={{ level: 2, xp: 18, levelXp: 8, nextLevelXp: 30 }} />,
		createFarmStore({ api: createFakeApi().api }),
	);
	return screen.getByRole("button");
}

describe("the player panel's XP picture (#1037)", () => {
	const { serveFrom, settle } = setUpServedArt();

	it("stands before the number once its file has decoded, as decoration", async () => {
		const url = serveFrom("panel-decoded", "xp-panel.webp");
		const meter = renderPanel();
		expect(meter.querySelector("img")).toBeNull();

		await settle(url, true);
		const picture = meter.querySelector("img");
		expect(picture?.getAttribute("src")).toBe(url);
		expect(picture?.getAttribute("alt")).toBe("");
		// On a phone the picture takes the word's place, so the name keeps its room.
		expect(screen.getByText("XP").className).toBe("phone:hidden");
		expect(picture?.nextSibling?.textContent).toBe("10 / 22");
	});

	it("leaves only the number when the file is missing", async () => {
		const url = serveFrom("panel-missing", "xp-panel.webp");
		const meter = renderPanel();
		await settle(url, false);

		expect(meter.querySelector("img")).toBeNull();
		expect(screen.getByText("10 / 22 XP")).toBeTruthy();
	});

	it("goes away if its own <img> fails", async () => {
		const url = serveFrom("panel-late-failure", "xp-panel.webp");
		const meter = renderPanel();
		await settle(url, true);
		const picture = meter.querySelector("img");
		if (picture === null) throw new Error("No picture.");

		fireEvent.error(picture);
		expect(meter.querySelector("img")).toBeNull();
	});
});
