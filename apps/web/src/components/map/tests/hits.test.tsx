import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { clientSim as sim } from "@/client/sim";
import { createHeldStore, renderWithStore } from "@/client/store/tests/held";

import { FarmMap } from "../index";
import { lotPosition, lots, tileSize, type LotPlace } from "../lots";

// #699: a lot's sprite is a square over a shorter tile, so it reaches over the lots behind it.
// jsdom draws no picture, so no picture's shape is read and each lot keeps its tile alone, as when a
// picture can't be read (#1207; its shapes are in pictures.test.tsx). jsdom has no layout, so these tests hit-test the map the way a browser would from what it
// renders: every element that takes pointer events, with its box from its inline styles, the
// topmost (by the lot's z-index) containing the point winning.

const farm = { ...sim.newFarm("farm-hits"), xp: 270 };

interface Box {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

interface Hittable {
	readonly element: HTMLElement;
	/** The lot's place in the stack: its wrapper's z-index. */
	readonly depth: number;
	readonly box: Box;
	readonly isDiamond: boolean;
}

/** At Level 9, every lot for sale can be bought, so each has its tag and opens its offer (#1288). */
function renderMap(onOpen = vi.fn()) {
	renderWithStore(<FarmMap onBuy={vi.fn()} onOpen={onOpen} />, createHeldStore(farm));
	const map = screen.getByRole("group", { name: "Farm map" });
	return { map, onOpen };
}

/** The pointer-events an element ends up with: its own inline value, else its nearest ancestor's. */
function readPointerEvents(element: HTMLElement): string {
	for (let node: HTMLElement | null = element; node !== null; node = node.parentElement) {
		if (node.style.pointerEvents !== "") return node.style.pointerEvents;
	}

	return "auto";
}

/**
 * Every element on the lots' tiles that takes pointer events, with its box in the content's px. A
 * lot for sale's price tag, sized by its text, is left out: jsdom can't place it.
 */
function findHittables(map: HTMLElement): Hittable[] {
	const content = map.firstElementChild as HTMLElement;
	const wrappers = [...content.children] as HTMLElement[];
	return wrappers.flatMap((wrapper) =>
		[wrapper, ...wrapper.querySelectorAll<HTMLElement>("*")]
			.filter((element) => readPointerEvents(element) !== "none")
			.filter((element) => element.closest("[data-price-tag]") === null)
			.map((element) => ({
				element,
				depth: Number(wrapper.style.zIndex),
				box: {
					x: readPx(wrapper.style.left) + readPx(element.style.left),
					y: readPx(wrapper.style.top) + readPx(element.style.top),
					width: readPx(element.style.width),
					height: readPx(element.style.height),
				},
				isDiamond: element.style.clipPath === "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)",
			})),
	);
}

function readPx(value: string): number {
	return value === "" ? 0 : Number(value.replace(/px$/, ""));
}

/** Whether `point` falls inside the diamond inscribed in `box`. */
function isInDiamond(box: Box, point: { x: number; y: number }): boolean {
	const dx = Math.abs(point.x - (box.x + box.width / 2)) / (box.width / 2);
	const dy = Math.abs(point.y - (box.y + box.height / 2)) / (box.height / 2);
	return dx + dy <= 1;
}

/** The middle of tile (col, row): `lotPosition` is the top left of the tile's box. */
function findTileCentre(tile: LotPlace): { x: number; y: number } {
	const { x, y } = lotPosition(tile);
	return { x: x + tileSize.width / 2, y: y + tileSize.height / 2 };
}

function hitTest(map: HTMLElement, point: { x: number; y: number }): HTMLElement {
	const hits = findHittables(map)
		.filter((h) => isInDiamond(h.box, point))
		.sort((a, b) => b.depth - a.depth);
	const [top, next] = hits;
	if (top === undefined) throw new Error(`Nothing takes a press at ${JSON.stringify(point)}.`);

	// The tiles tile the plane, so no two lots' hit areas share a tile's centre.
	expect(next).toBeUndefined();
	return top.element;
}

describe("FarmMap hit areas", () => {
	it("with no picture read, takes pointer events on each lot's footprint diamond, never on its sprite", () => {
		const { map } = renderMap();
		const tags = [...map.querySelectorAll<HTMLElement>("[data-price-tag]")];
		expect(tags.length).toBeGreaterThan(0);
		// Over every lot, in their layer, so no lot in front covers them (#1288).
		for (const tag of tags) expect(tag.closest("[data-lot-labels]")).not.toBeNull();

		const hittables = findHittables(map);
		expect(hittables).toHaveLength(lots.length);
		for (const [i, hittable] of hittables.entries()) {
			const footprint = lots[i]?.footprint ?? Number.NaN;
			expect(hittable.isDiamond).toBe(true);
			expect(hittable.box.width).toBe(tileSize.width * footprint);
			expect(hittable.box.height).toBe(tileSize.height * footprint);
			expect(hittable.element.closest("button")).not.toBeNull();
		}
	});

	it("takes a press on every tile of a footprint-2 lot, stacked by its front tile", async () => {
		const { map } = renderMap();
		const bakery = lots.find((lot) => lot.label === "Bakery");
		if (bakery?.footprint !== 2) throw new Error("The bakery's footprint is 2 (#950).");
		const button = screen.getByRole("button", { name: /^Buy Bakery, / });
		const zIndex = (name: RegExp) =>
			Number(screen.getByRole("button", { name }).parentElement?.style.zIndex);

		const { col, row } = bakery;
		for (const tile of [bakery, { col: col + 1, row }, { col, row: row + 1 }]) {
			expect(hitTest(map, findTileCentre(tile)).closest("button")).toBe(button);
		}
		expect(zIndex(/^Buy Bakery, /)).toBe(col + 1 + (row + 1));
		// Plot 4 stands in front of the barn's front tile, so it stacks over it (#1040).
		expect(zIndex(/^Barn/)).toBeLessThan(zIndex(/^Plot 4/));
		await userEvent.click(hitTest(map, findTileCentre({ col: col + 1, row: row + 1 })));
		expect(screen.getByRole("dialog", { name: "Bakery" })).toBeTruthy();
	});

	it.each(lots.map((lot) => [lot.label, lot] as const))(
		"opens %s on a press at the centre of its tile",
		async (_label, lot) => {
			const { map, onOpen } = renderMap();

			await userEvent.click(hitTest(map, findTileCentre(lot)));

			if (lot.kind === "plot" || lot.kind === "barn" || lot.kind === "orderStall") {
				expect(onOpen).toHaveBeenCalledExactlyOnceWith(lot);
			} else {
				expect(screen.getByRole("dialog", { name: lot.label })).toBeTruthy();
				expect(onOpen).not.toHaveBeenCalled();
			}
		},
	);
});
