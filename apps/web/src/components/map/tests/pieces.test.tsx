import { act, fireEvent, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { FarmState, OwnedFacility } from "@sunny-pastures/sim";

import { useFarmHarness } from "@/client/store/tests/clock";

import { renderLoadedFarm } from "../../Game/tests/loaded";
import { decorations } from "../decorations";
import { lotDepth, lots } from "../lots";
import { getLotBadge, getLotTile } from "./press";

const start = 1_000_000;

const harness = useFarmHarness(start);

// jsdom has no pointer capture; the drag asks for it once a press becomes a drag.
beforeAll(() => {
	HTMLElement.prototype.setPointerCapture = vi.fn();
});

function owned(jobs: OwnedFacility["jobs"] = []): OwnedFacility {
	return { tier: 1, jobs, lastRecipe: null, addOns: { loop: false, collector: false } };
}

/**
 * Every kind of piece: the feed mill with 2 chicken feed done (its token), the bakery, the chicken
 * pen, the dairy and the cow pen for sale, plot 1 empty and plot 2 growing and plot 3 ripe.
 */
const changes: Partial<FarmState> = {
	facilities: [owned([{ status: "done", recipe: "chickenFeed" }]), owned(), null],
	pens: [{ trough: 0, animals: [{ status: "idle" }], products: 0 }, null],
	plots: [
		{ status: "empty" },
		{ status: "growing", crop: "wheat", readyAt: start + 60_000 },
		{ status: "ready", crop: "wheat" },
		...Array.from({ length: 3 }, () => ({ status: "empty" }) as const),
	],
};

/** The map's moving content, found before a dialog hides the map from assistive tech. */
function findContent(): HTMLElement {
	return screen.getByRole("group", { name: "Farm map" }).firstElementChild as HTMLElement;
}

/** React Aria clicks for a touch 80 ms after its release; this waits past it, on a real timer. */
async function waitPastTouchClick() {
	await act(() => new Promise((resolve) => setTimeout(resolve, 120)));
}

/** A press on `target` that moves `dx` px before it ends, with the click a browser sends after. */
async function drag(target: HTMLElement, dx: number, pointerType: string) {
	const at = { pointerId: 1, pointerType, clientY: 10 };
	fireEvent.pointerDown(target, { ...at, clientX: 10, buttons: 1 });
	fireEvent.pointerMove(target, { ...at, clientX: 10 + dx, buttons: 1 });
	fireEvent.pointerUp(target, { ...at, clientX: 10 + dx });
	if (pointerType === "mouse") {
		fireEvent.click(target, { detail: 1, clientX: 10 + dx, clientY: 10 });
	}
	await waitPastTouchClick();
}

const pieces = [
	{ piece: "a building", name: /^Bakery/, opens: "Bakery" },
	{ piece: "a pen", name: /^Chicken pen/, opens: "Chicken pen" },
	{ piece: "a lot for sale", name: /^Buy Dairy, /, opens: "Dairy" },
	{ piece: "the barn", name: /^Barn/, opens: "Storage" },
	{ piece: "the order stall", name: /^Order stall/, opens: "Orders" },
	{ piece: "an empty plot", name: /^Plot 1: empty/, opens: "Plant on plot 1" },
	{
		piece: "a growing plot",
		name: /^Plot 2: wheat, growing/,
		opens: "Wheat on plot 2",
	},
];

// Under the map's 4 px a press is the piece's tap; past it, a drag that pans, as from the grass.
describe("a press on a piece of the map (#1206)", () => {
	describe.each(["mouse", "touch"])("by %s", (pointerType) => {
		it("pans and opens nothing on a drag from a Buy tag, and opens the offer on its tap (#1288)", async () => {
			await renderLoadedFarm(harness, start, changes);
			const tag = () => document.querySelector<HTMLElement>('[data-price-tag="facility-2"]');
			const before = findContent().style.transform;
			const from = tag();
			if (from === null) throw new Error("The dairy has no Buy tag.");

			await drag(from, 10, pointerType);

			expect(findContent().style.transform).not.toBe(before);
			expect(screen.queryByRole("dialog")).toBeNull();
			fireEvent.click(tag() ?? from, { detail: 1, clientX: 10, clientY: 10 });
			expect(screen.getByRole("dialog", { name: "Dairy" })).toBeTruthy();
		});

		it.each(pieces)("pans and opens nothing on a drag from $piece", async ({ name }) => {
			await renderLoadedFarm(harness, start, changes);
			const before = findContent().style.transform;

			await drag(getLotTile(name), 30, pointerType);

			expect(findContent().style.transform).not.toBe(before);
			expect(screen.queryByRole("dialog")).toBeNull();
		});

		it.each(pieces)("opens $opens on a press that moves under 4 px", async ({ name, opens }) => {
			await renderLoadedFarm(harness, start, changes);
			const content = findContent();
			const before = content.style.transform;

			await drag(getLotTile(name), 3, pointerType);

			// A lot's offer moves the map no more than a panel does (admin, 22 Dec 2026, #1439).
			expect(content.style.transform).toBe(before);
			expect(screen.getByRole("dialog", { name: opens })).toBeTruthy();
		});
	});

	it("drops the pressed look as the drag starts, and opens nothing on the piece it ends on", async () => {
		await renderLoadedFarm(harness, start, changes);
		const from = getLotTile(/^Bakery/);
		const to = getLotTile(/^Chicken pen/);
		const mouse = { pointerId: 1, pointerType: "mouse", clientY: 10 };

		fireEvent.pointerDown(from, { ...mouse, clientX: 10 });
		expect(from.closest("button")?.hasAttribute("data-pressed")).toBe(true);
		fireEvent.pointerMove(to, { ...mouse, clientX: 60 });
		expect(from.closest("button")?.hasAttribute("data-pressed")).toBe(false);
		fireEvent.pointerUp(to, mouse);
		fireEvent.click(to, { detail: 1 });

		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it.each(["mouse", "touch"])(
		"collects a goods token on a tap and pans on a drag, by %s",
		async (pointerType) => {
			await renderLoadedFarm(harness, start, changes);
			const token = screen.getByRole("button", {
				name: "Collect 2 chicken feed from the feed mill",
			});
			const before = findContent().style.transform;

			await drag(token, 30, pointerType);
			expect(findContent().style.transform).not.toBe(before);
			expect(harness.fake.sends).toHaveLength(0);

			await drag(token, 0, pointerType);
			expect(harness.fake.sends[0]?.request.action).toMatchObject({ type: "collect" });
		},
	);

	it("leaves a ripe plot's drag its swipe, which harvests, and doesn't pan under it", async () => {
		await renderLoadedFarm(harness, start, changes);
		const before = findContent().style.transform;
		document.elementFromPoint = () => null;

		await drag(getLotTile(/^Harvest the wheat on plot 3/), 30, "mouse");

		expect(findContent().style.transform).toBe(before);
		expect(harness.fake.sends[0]?.request.action).toEqual({ type: "harvest", plot: 2 });
	});

	// A pinch moves the second finger 80 px away; a still one lifts both where they landed.
	it.each([
		{ fingers: "a pinch", spread: 80 },
		{ fingers: "two still fingers", spread: 0 },
	])("opens neither piece for $fingers on two pieces", async ({ spread }) => {
		await renderLoadedFarm(harness, start, changes);
		const before = findContent().style.transform;
		const first = getLotTile(/^Bakery/);
		const second = getLotTile(/^Chicken pen/);
		const finger = (id: number, x: number) => ({
			pointerId: id,
			pointerType: "touch",
			clientX: x,
			clientY: 100,
		});

		fireEvent.pointerDown(first, finger(1, 100));
		fireEvent.pointerDown(second, finger(2, 140));
		if (spread > 0) fireEvent.pointerMove(second, finger(2, 140 + spread));
		fireEvent.pointerUp(second, finger(2, 140 + spread));
		fireEvent.pointerUp(first, finger(1, 100));
		await waitPastTouchClick();

		expect(findContent().style.transform !== before).toBe(spread > 0);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("forgets a touch that lifts off the map, so the next tap still opens its piece", async () => {
		await renderLoadedFarm(harness, start, changes);
		const touch = (pointerId: number) => ({ pointerId, pointerType: "touch", isPrimary: true });

		fireEvent.pointerDown(getLotTile(/^Bakery/), touch(1));
		fireEvent.pointerUp(document.body, touch(1));
		fireEvent.pointerDown(getLotTile(/^Chicken pen/), touch(2));
		fireEvent.pointerUp(getLotTile(/^Chicken pen/), touch(2));
		await waitPastTouchClick();

		expect(screen.getByRole("dialog", { name: "Chicken pen" })).toBeTruthy();
	});

	it("closes a building's hover card as a drag starts, and opens none while it goes on", async () => {
		const running = { status: "running", recipe: "bread", readyAt: start + 60_000 } as const;
		const [mill, bakery] = changes.facilities ?? [];
		if (!mill || !bakery) throw new Error("The farm has no mill and bakery.");
		const milling = { ...running, recipe: "chickenFeed" };
		const facilities = [
			{ ...mill, jobs: [milling] },
			{ ...bakery, jobs: [running] },
		];
		const user = await renderLoadedFarm(harness, start, { ...changes, facilities });
		const tile = getLotTile(/^Bakery/);
		const badge = getLotBadge(/^Bakery/);
		await user.hover(badge);
		expect(screen.getByRole("group", { name: "Bakery" })).toBeTruthy();

		const mouse = { pointerId: 1, pointerType: "mouse", clientY: 10 };
		fireEvent.pointerDown(tile, { ...mouse, clientX: 10 });
		fireEvent.pointerMove(tile, { ...mouse, clientX: 30 });
		expect(screen.queryByRole("group", { name: "Bakery" })).toBeNull();

		fireEvent.pointerLeave(badge, { ...mouse, buttons: 1 });
		fireEvent.pointerEnter(getLotBadge(/^Feed mill/), { ...mouse, buttons: 1 });
		await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
		expect(screen.queryByRole("group", { name: "Bakery" })).toBeNull();
		expect(screen.queryByRole("group", { name: "Feed mill" })).toBeNull();
		fireEvent.pointerUp(tile, mouse);
	});

	it("draws a working lot's badge over every lot and decoration, on its lot's top edge (#1508)", async () => {
		const milling = owned([{ status: "running", recipe: "chickenFeed", readyAt: start + 60_000 }]);
		await renderLoadedFarm(harness, start, {
			pens: [
				{ trough: 0, animals: [{ status: "producing", readyAt: start + 90_000 }], products: 0 },
			],
			facilities: [milling],
		});

		for (const name of [/^Chicken pen/, /^Feed mill/]) {
			const place = getLotBadge(name).parentElement;
			const layer = place?.closest<HTMLElement>("[data-lot-labels]");
			const depths = [...lots.map(lotDepth), ...decorations.map(({ depth }) => depth ?? 0)];
			expect(Number(layer?.style.zIndex)).toBeGreaterThan(Math.max(...depths));

			const lot = getLotTile(name).closest("button")?.closest<HTMLElement>("div[style]");
			expect(place?.style.left).toBe(lot?.style.left);
			expect(place?.style.top).toBe(lot?.style.top);
			expect(place?.style.width).toBe(lot?.style.width);
		}
	});
});
