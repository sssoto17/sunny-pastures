import { act, fireEvent, screen, waitFor, waitForElementToBeRemoved } from "@testing-library/react";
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

/** Gives the lot called `name` a box on the screen, which jsdom has none of. */
function standLot(name: RegExp, at: { readonly right: number; readonly top: number }) {
	const lot = getLotTile(name).closest("button")?.parentElement;
	if (!lot) throw new Error("The button has no lot.");

	const box = { ...at, left: at.right - 100, bottom: at.top + 100, width: 100, height: 100 };
	vi.spyOn(lot, "getBoundingClientRect").mockReturnValue(box as DOMRect);
}

/** The hover card named `label`, or null while none is open. */
function queryCard(label: string) {
	return screen.queryByRole("group", { name: label });
}

/** Moves keyboard focus onto `label`'s button from another element, as Tab does. */
function tabOnto(label: string) {
	fireEvent.keyDown(document.body, { key: "Tab" });
	act(() => {
		screen.getByRole("group", { name: "Farm map" }).focus();
		getLotTile(new RegExp(`^${label}`))
			.closest("button")
			?.focus();
	});
}

describe.each([{ label: "Chicken pen" }, { label: "Bakery" }])(
	"the hover card of the $label (#1369)",
	({ label }) => {
		const name = new RegExp(`^${label}`);

		it("opens from the badge alone, and closes once the pointer leaves both", async () => {
			const user = await renderLoadedFarm(harness, start, working);

			await user.hover(getLotTile(name));
			expect(queryCard(label)).toBeNull();

			await user.hover(getLotBadge(name));
			const card = screen.getByRole("group", { name: label });
			await user.hover(card);
			await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
			expect(queryCard(label)).toBe(card);

			await user.hover(getLotTile(name));
			await waitForElementToBeRemoved(card);
		});

		it("stands its disc on the badge, drawn at the map's zoom as the badge is", async () => {
			const user = await renderLoadedFarm(harness, start, working);
			await user.click(screen.getByRole("button", { name: "Zoom in" }));
			const badge = getLotBadge(name);
			const zoom = Number(getComputedStyle(badge).getPropertyValue("--map-zoom"));
			expect(zoom).not.toBe(1);
			standLot(name, { right: 500, top: 300 });
			const picture = badge.querySelector("img")?.className;

			await user.hover(badge);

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

		it("opens on keyboard focus, and closes on Escape or as the focus leaves", async () => {
			await renderLoadedFarm(harness, start, working);

			tabOnto(label);
			expect(queryCard(label)).toBeTruthy();
			fireEvent.keyDown(document.body, { key: "Escape" });
			expect(queryCard(label)).toBeNull();

			tabOnto(label);
			const card = screen.getByRole("group", { name: label });
			act(() => {
				screen.getByRole("group", { name: "Farm map" }).focus();
			});
			await waitForElementToBeRemoved(card);
		});

		it("stays closed as a closing panel hands the focus back", async () => {
			await renderLoadedFarm(harness, start, working);
			// As BesideCard fades out (#1412): inert, with the focus still on its button.
			const panel = document.createElement("div");
			panel.setAttribute("inert", "");
			const close = panel.appendChild(document.createElement("button"));
			document.body.append(panel);
			fireEvent.keyDown(document.body, { key: "Escape" });
			act(() => {
				close.focus();
				getLotTile(name).closest("button")?.focus();
			});
			panel.remove();

			expect(document.activeElement).toBe(getLotTile(name).closest("button"));
			expect(queryCard(label)).toBeNull();
		});

		it("follows its badge while the keys pan and zoom the map", async () => {
			await renderLoadedFarm(harness, start, working);
			standLot(name, { right: 500, top: 300 });
			tabOnto(label);
			const float = screen.getByRole("group", { name: label }).parentElement?.style;
			const zoom = Number(float?.getPropertyValue("--map-zoom"));

			standLot(name, { right: 440, top: 300 });
			fireEvent.keyDown(getLotTile(name), { key: "ArrowRight" });
			await waitFor(() => {
				expect(Number.parseFloat(float?.left ?? "") + 9).toBeCloseTo(440 - 36 * zoom);
			});

			fireEvent.keyDown(getLotTile(name), { key: "+" });
			await waitFor(() => {
				expect(Number(float?.getPropertyValue("--map-zoom"))).toBeGreaterThan(zoom);
			});
		});

		it("opens the panel on a press on its disc, which covers the badge", async () => {
			const user = await renderLoadedFarm(harness, start, working);
			await user.hover(getLotBadge(name));
			const disc = queryCard(label)?.querySelector("[data-progress]");

			fireEvent.click(disc ?? document.body);

			expect(screen.getByRole("dialog", { name: label })).toBeTruthy();
			expect(queryCard(label)).toBeNull();
		});

		it("opens for no touch and no held button", async () => {
			await renderLoadedFarm(harness, start, working);
			const badge = getLotBadge(name);

			fireEvent.pointerEnter(badge, { pointerType: "touch" });
			fireEvent.pointerEnter(badge, { pointerType: "mouse", buttons: 1 });

			expect(queryCard(label)).toBeNull();
		});

		it("has none while nothing is on its way, by mouse or keyboard", async () => {
			const user = await renderLoadedFarm(harness, start, {
				pens: [{ trough: 0, animals: [{ status: "idle" }], products: 0 }],
				facilities: (working.facilities ?? []).map((owned) => owned && { ...owned, jobs: [] }),
			});

			await user.hover(getLotTile(name));
			tabOnto(label);

			expect(queryCard(label)).toBeNull();
		});
	},
);

describe("a working lot's badge", () => {
	it("names its pen to a feed held over it, which feeds the pen (#1263)", async () => {
		await renderLoadedFarm(harness, start, working);

		expect(getLotBadge(/^Chicken pen/).closest("[data-pen='0']")).not.toBeNull();
	});
});

describe("the bakery's badge (#1369)", () => {
	it("opens the panel on a press, as the pen's does", async () => {
		await renderLoadedFarm(harness, start, working);

		fireEvent.click(getLotBadge(/^Bakery/));

		expect(screen.getByRole("dialog", { name: "Bakery" })).toBeTruthy();
	});
});
