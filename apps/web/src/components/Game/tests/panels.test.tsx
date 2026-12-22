import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { FarmState, OwnedFacility, OwnedPen } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";

import { getLotTile } from "../../map/tests/press";
import { renderLoadedFarm } from "./loaded";

const start = 1_000_000;
const harness = useFarmHarness(start);

const pen: OwnedPen = { trough: 0, animals: [{ status: "idle" }], products: 0 };
const facility: OwnedFacility = {
	tier: 1,
	jobs: [],
	lastRecipe: null,
	addOns: { loop: false, collector: false },
};

/** A farm with the bakery's panel open on a desktop: jsdom has no `matchMedia`, so no phone. */
async function renderOpenBakery(changes: Partial<FarmState> = {}) {
	const user = await renderLoadedFarm(harness, start, {
		pens: [pen],
		facilities: [facility, facility],
		...changes,
	});
	await user.click(getLotTile(/^Bakery/));
	expect(listDialogs()).toEqual(["Bakery"]);
	return user;
}

/** The names of the dialogs on screen, a modal's alone while it hides the rest. */
function listDialogs(): readonly (string | null)[] {
	return screen
		.queryAllByRole("dialog", { hidden: true })
		.map((dialog) => within(dialog).queryAllByRole("heading", { level: 3, hidden: true }))
		.map(([title]) => title?.textContent ?? null);
}

type User = ReturnType<typeof userEvent.setup>;

describe("an open panel on a desktop", () => {
	it.each([
		["Feed mill", /^Feed mill/],
		["Chicken pen", /^Chicken pen/],
		["Storage", "Barn"],
		["Orders", "Order stall"],
		["Cow pen", /^Buy Cow pen/],
	] as const)("gives way to %s at one press on the map", async (name, lot) => {
		const user = await renderOpenBakery();

		await user.click(getLotTile(lot));

		expect(listDialogs()).toEqual([name]);
	});

	it("gives way to a plot's strip, and to the HUD's Orders", async () => {
		const user = await renderOpenBakery();
		await user.click(getLotTile(/^Plot 1/));
		expect(screen.getByRole("dialog", { name: "Plant on plot 1" })).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "Bakery", hidden: true })).toBeNull();
		await user.keyboard("{Escape}");

		await user.click(getLotTile(/^Bakery/));
		await user.click(screen.getByRole("button", { name: /^Orders/ }));
		expect(listDialogs()).toEqual(["Orders"]);
	});

	it("stays as the player collects goods, feeds the pen, harvests or presses the map's buttons", async () => {
		const goods: OwnedPen = { ...pen, products: 1 };
		const presses: readonly ((user: User) => Promise<void>)[] = [
			(user) =>
				user.click(screen.getByRole("button", { name: "Collect 1 egg from the chicken pen" })),
			(user) => user.click(screen.getByRole("button", { name: /^Feed the chickens/ })),
			(user) => user.click(getLotTile(/^Harvest the wheat on plot 1/)),
			(user) => user.click(screen.getByRole("button", { name: "Zoom in" })),
			(user) => user.click(getLotTile(/^Bakery/)),
		];
		const user = await renderOpenBakery({
			pens: [goods],
			barn: { chickenFeed: 2 },
			plots: [{ status: "ready", crop: "wheat" }],
		});

		for (const press of presses) {
			await press(user);
			expect(listDialogs()).toEqual(["Bakery"]);
		}
		expect(harness.fake.sends.length).toBeGreaterThan(0);
	});

	it("closes on a tap on the grass", async () => {
		const user = await renderOpenBakery();

		// The map itself, where no lot stands: its grass takes no pointer.
		await user.click(screen.getByRole("group", { name: "Farm map" }));

		expect(listDialogs()).toEqual([]);
	});
});
