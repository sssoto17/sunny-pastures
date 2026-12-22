import { describe, expect, it } from "vitest";

import { clientSim as sim } from "@/client/sim";
import { readSpriteScale } from "@/client/sprites";
import { createHeldStore } from "@/client/store/tests/held";

import { findFootprintBox, findOutlinePath, findStartingFrame, lots, selectLotLook } from "../lots";
import { zoomRange } from "../view";
import { findLot } from "./press";

/** Every tile a lot covers, as "col,row". */
function listTiles(lot: (typeof lots)[number]): string[] {
	return Array.from({ length: lot.footprint ** 2 }, (_, i) => {
		const col = lot.col + (i % lot.footprint);
		const row = lot.row + Math.floor(i / lot.footprint);
		return `${String(col)},${String(row)}`;
	});
}

describe("lots", () => {
	it("has each lot's footprint from the issue's table (#950, decision 10)", () => {
		const footprints = lots.map((lot) => [lot.label, lot.footprint]);

		expect(footprints).toEqual([
			["Plot 1", 1],
			["Plot 2", 1],
			["Plot 3", 1],
			["Plot 4", 1],
			["Plot 5", 1],
			["Plot 6", 1],
			["Chicken pen", 2],
			["Feed mill", 1],
			["Bakery", 2],
			["Cow pen", 2],
			["Dairy", 2],
			["Barn", 2],
			["Order stall", 1],
		]);
	});

	it("never puts two footprints on one tile", () => {
		const tiles = lots.flatMap(listTiles);

		expect(new Set(tiles).size).toBe(tiles.length);
	});

	it("keeps the six plots where the admin laid them out (#1040)", () => {
		const plots = lots
			.filter((lot) => lot.kind === "plot")
			.map((lot) => `${String(lot.col)},${String(lot.row)}`);

		expect(plots).toEqual(["3,1", "4,1", "6,1", "2,2", "4,3", "5,3"]);
	});

	it("keeps the barn's art clear of the order stall (#1040)", () => {
		const barn = findFootprintBox(findLot("Barn"));
		const stall = findFootprintBox(findLot("Order stall"));
		// The barn's art is 621 px wide in the v3 export (#1274) and centred on its footprint, so it
		// hangs over.
		const artLeft = barn.x + barn.width / 2 - (621 * readSpriteScale("barnBuilding")) / 2;

		expect(stall.x + stall.width).toBeLessThan(artLeft);
	});

	it("keeps the feed mill's footprint left of every plot, so height alone never covers one (#1040)", () => {
		const mill = findFootprintBox(findLot("Feed mill"));
		for (const lot of lots.filter((each) => each.kind === "plot")) {
			expect(findFootprintBox(lot).x, lot.label).toBeGreaterThan(mill.x + mill.width);
		}
	});

	it("keeps every plot's tap area at least 44 × 44 CSS px at the farthest zoom (#1091)", () => {
		for (const lot of lots.filter((each) => each.kind === "plot")) {
			const { width, height } = findFootprintBox(lot);
			expect(Math.min(width, height) * zoomRange.min).toBeGreaterThanOrEqual(44);
		}
	});
});

describe("findStartingFrame", () => {
	it("is as large as the starting lots with room for their art, centred on every lot (#1039, #1084)", () => {
		// The starting lots span x -320..448 (the stall to plot 3) and y 37..370 (the barn to plot 6).
		// Half a tile's width of headroom sits above for tall art, and as much below: 768 × 461. Every
		// lot spans x -320..768 and y 37..592, centre (224, 314.5).
		expect(findStartingFrame()).toEqual({ x: -160, y: 84, width: 768, height: 461 });
	});

	it("is centred on the middle of every lot on the map, bought or for sale (#1084)", () => {
		const boxes = lots.map(findFootprintBox);
		const top = Math.min(...boxes.map((b) => b.y));
		const bottom = Math.max(...boxes.map((b) => b.y + b.height));
		const left = Math.min(...boxes.map((b) => b.x));
		const right = Math.max(...boxes.map((b) => b.x + b.width));
		const frame = findStartingFrame();

		expect(frame.x + frame.width / 2).toBe((left + right) / 2);
		expect(frame.y + frame.height / 2).toBe((top + bottom) / 2);
	});
});

describe("findOutlinePath", () => {
	it("rounds each corner of the diamond, cut a fifth along both of its edges (#1240's Resolution)", () => {
		// The footprint-1 diamond, 1 px inside its 128 × 74 box: top (64, 1), right (127, 37),
		// bottom (64, 73), left (1, 37).
		expect(findOutlinePath(128, 74)).toBe(
			[
				"M51.4 8.2 Q64 1 76.6 8.2",
				"L114.4 29.8 Q127 37 114.4 44.2",
				"L76.6 65.8 Q64 73 51.4 65.8",
				"L13.6 44.2 Q1 37 13.6 29.8 Z",
			].join(" "),
		);
	});
});

describe("selectLotLook", () => {
	const farm = sim.newFarm("farm-look");

	/** What the lot called `name` shows on a new farm with `xp` and `coins`. */
	function readLook(name: string, xp: number, coins: number) {
		return selectLotLook(findLot(name))(createHeldStore({ ...farm, xp, coins }).getState());
	}

	it("gives a lot whose Level is reached its price, and no Level (#1288)", () => {
		const look = readLook("Feed mill", 10, 500);

		expect(look).toMatchObject({ isForSale: true, sprite: null, opensAt: null });
		expect(look.price).toBeGreaterThan(0);
		expect(look.name).toBe(`Buy Feed mill, ${String(look.price)} coins`);
	});

	it("gives a lot the farm only lacks the coins for the same look (#1346)", () => {
		expect(readLook("Feed mill", 10, 0)).toEqual(readLook("Feed mill", 10, 500));
	});

	it("gives a locked lot the Level that opens it, and no price (#1288)", () => {
		const look = readLook("Bakery", 10, 500);

		expect(look).toMatchObject({ isForSale: true, price: null, opensAt: 3 });
		expect(look.name).toBe("Bakery, for sale, opens at Level 3");
	});

	it("opens a lot once the farm it reads reaches the Level (#1346)", () => {
		const select = selectLotLook(findLot("Feed mill"));

		expect(select(createHeldStore({ ...farm, xp: 0 }).getState()).opensAt).toBe(2);
		expect(select(createHeldStore({ ...farm, xp: 10 }).getState()).opensAt).toBeNull();
	});
});
