import { describe, expect, it } from "vitest";

import { lots } from "../lots";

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

	it("keeps the six plots together, in two rows of three", () => {
		const plots = lots
			.filter((lot) => lot.kind === "plot")
			.map((lot) => `${String(lot.col)},${String(lot.row)}`);

		expect(plots).toEqual(["0,0", "1,0", "2,0", "0,1", "1,1", "2,1"]);
	});
});
