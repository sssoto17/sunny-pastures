import { describe, expect, it } from "vitest";

import { findFootprintBox, findStartingFrame, lots } from "../lots";
import { zoomRange } from "../view";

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

	it("keeps every plot's tap area at least 44 × 44 CSS px at the farthest zoom (#1091)", () => {
		for (const lot of lots.filter((each) => each.kind === "plot")) {
			const { width, height } = findFootprintBox(lot);
			expect(Math.min(width, height) * zoomRange.min).toBeGreaterThanOrEqual(44);
		}
	});
});

describe("findStartingFrame", () => {
	it("is as large as the starting lots with room for their art, centred on every lot (#1039, #1084)", () => {
		// Plots span x -64..256, the barn -256..0 and the stall -64..64; the plots start at y 0 and
		// the barn and stall end at 259. Half a tile's width of headroom sits above for tall art, and
		// as much below: 512 × 387. Every lot spans x -256..640 and y 0..518, centre (192, 259).
		expect(findStartingFrame()).toEqual({ x: -64, y: 65.5, width: 512, height: 387 });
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
