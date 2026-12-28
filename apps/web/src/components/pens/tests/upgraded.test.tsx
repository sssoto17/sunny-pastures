import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OwnedPen } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { getLotTile } from "../../map/tests/press";

const start = 1_000_000;
const harness = useFarmHarness(start);
const laying = { status: "producing", readyAt: start + 90_000 } as const;
const chickens: OwnedPen = { trough: 0, animals: [laying, laying, laying], products: 0 };
const cows: OwnedPen = { trough: 0, animals: [laying, laying], products: 0 };

const animate = vi.fn();

/** The pictures dropped onto the map, by their decoration's file or their animal's spot. */
const listDropped = () =>
	animate.mock.contexts.map((each) => {
		if (!(each instanceof HTMLElement)) throw new Error("Only an element animates.");

		const spot = each.closest<HTMLElement>("[data-spot]")?.dataset["spot"];
		return each.dataset["decoration"]?.split("@")[0] ?? `spot ${String(spot)}`;
	});

beforeEach(() => {
	vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", "https://art.test");
	// jsdom has neither: every picture counts as loaded, and an animation is only noted.
	vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
	HTMLElement.prototype.animate = animate;
});

afterEach(() => {
	Reflect.deleteProperty(HTMLElement.prototype, "animate");
	animate.mockReset();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	localStorage.clear();
});

/** Opens the pen called `name` on a rich farm at the top Level and presses `upgrade`. */
async function buy(name: "Chicken pen" | "Cow pen", upgrade: RegExp) {
	localStorage.setItem("sunny-pastures:level-shown", "5");
	const user = await renderLoadedFarm(harness, start, {
		xp: 5000,
		coins: 2000,
		pens: [chickens, cows],
	});
	expect(listDropped()).toEqual([]);
	await user.click(getLotTile(new RegExp(`^${name}`)));
	const panel = screen.getByRole("dialog", { name });
	await user.click(within(panel).getByRole("button", { name: upgrade }));
}

/** The words rising off the pen, once the piece has landed; the farm's clock leaves timers real. */
const waitForWords = () =>
	vi.waitFor(() => {
		const burst = document.querySelector("[data-burst]");
		expect(burst).not.toBeNull();
		return burst?.textContent;
	});

describe("a pen's upgrade on the map (#1527)", () => {
	it.each([
		["Chicken pen", "props/filled_sack_1.webp", 5],
		["Cow pen", "props/haystack_1.webp", 3],
	] as const)(
		"drops the %s's larger trough and its %s in, then leaves",
		async (name, added, holds) => {
			await buy(name, /^Larger trough/);

			expect(listDropped().toSorted()).toEqual(["props/feed_trough_1.webp", added]);
			expect(await waitForWords()).toBe(`Holds ${String(holds)} portions`);
		},
	);

	it.each([
		["Chicken pen", "spot 3", "+1 chicken"],
		["Cow pen", "spot 2", "+1 cow"],
	] as const)("drops the %s's new animal onto %s", async (name, spot, words) => {
		await buy(name, /^Add a /);

		expect(listDropped()).toEqual([spot]);
		expect(await waitForWords()).toBe(words);
	});
});
