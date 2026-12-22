import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

/** Gives the lot `badge` stands on a box on the screen, which jsdom has none of. */
function standLot(badge: HTMLElement, at: { readonly right: number; readonly top: number }) {
	const lot = badge.parentElement;
	if (lot === null) throw new Error("The badge has no lot.");

	const box = { ...at, left: at.right - 100, bottom: at.top + 100, width: 100, height: 100 };
	vi.spyOn(lot, "getBoundingClientRect").mockReturnValue(box as DOMRect);
}

describe.each([{ label: "Chicken pen" }, { label: "Bakery" }])(
	"the hover card of the $label (#1369)",
	({ label }) => {
		const name = new RegExp(`^${label}`);

		it("stands its disc on the badge, drawn at the map's zoom as the badge is", async () => {
			const user = await renderLoadedFarm(harness, start, working);
			await user.click(screen.getByRole("button", { name: "Zoom in" }));
			const badge = getLotBadge(name);
			const zoom = Number(getComputedStyle(badge).getPropertyValue("--map-zoom"));
			expect(zoom).not.toBe(1);
			standLot(badge, { right: 500, top: 300 });
			const picture = badge.querySelector("img")?.className;

			await user.hover(getLotTile(name));

			const card = screen.getByRole("group", { name: label });
			expect(card.querySelector("[data-progress] img")?.className).toBe(picture);
			const disc = card.querySelector("[data-progress]")?.parentElement;
			expect(disc?.className).toContain("*:origin-top-left *:[scale:var(--map-zoom,1)]");
			// The badge: 48 map px wide, a quarter of it past the lot's right, standing on its top. The
			// card's border and padding put its disc 9 px in.
			const float = card.parentElement?.style;
			expect(float?.getPropertyValue("--map-zoom")).toBe(String(zoom));
			expect(Number.parseFloat(float?.left ?? "") + 9).toBeCloseTo(500 - 36 * zoom);
			expect(Number.parseFloat(float?.top ?? "") + 9).toBeCloseTo(300 - 48 * zoom);
		});
	},
);
