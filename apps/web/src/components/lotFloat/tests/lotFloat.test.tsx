import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { FarmState } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { getLotBadge, getLotTile } from "../../map/tests/press";

const start = 1_000_000;

const harness = useFarmHarness(start);

const readyAt = start + 90_000;

/** A chicken laying and a bakery baking, so both lots have a badge. */
const working: Partial<FarmState> = {
	pens: [{ trough: 0, animals: [{ status: "producing", readyAt }], products: 0 }],
	facilities: [
		{ tier: 1, jobs: [], lastRecipe: null, addOns: { loop: false, collector: false } },
		{
			tier: 1,
			jobs: [{ status: "running", recipe: "bread", readyAt }],
			lastRecipe: null,
			addOns: { loop: false, collector: false },
		},
	],
};

describe.each([{ label: "Chicken pen" }, { label: "Bakery" }])(
	"the hover card of the $label (#1369)",
	({ label }) => {
		const name = new RegExp(`^${label}`);

		it("draws its disc at the map's zoom, as the badge is drawn", async () => {
			const user = await renderLoadedFarm(harness, start, working);
			await user.click(screen.getByRole("button", { name: "Zoom in" }));
			const badge = getLotBadge(name);
			const zoom = getComputedStyle(badge).getPropertyValue("--map-zoom");
			expect(Number(zoom)).not.toBe(1);
			const picture = badge.querySelector("img")?.className;

			await user.hover(getLotTile(name));

			const card = screen.getByRole("group", { name: label });
			expect(getComputedStyle(card).getPropertyValue("--map-zoom")).toBe(zoom);
			expect(card.querySelector("[data-progress] img")?.className).toBe(picture);
		});
	},
);
