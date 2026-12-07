import { describe, expect, it } from "vitest";

import { lots, tileSize } from "../lots";
import { findWorld } from "../world";

describe("findWorld", () => {
	it("bounds the current lots' tiles and a 3-tile margin as a screen-aligned rectangle", () => {
		// The lots cover cols 0..5 and rows 0..2, so the world's tiles are cols -3..8, rows -3..5:
		// tile (-3, 5) is its left corner, (8, -3) its right, (-3, -3) its top and (8, 5) its bottom.
		const world = findWorld(lots.map((lot) => ({ ...lot, footprint: 1 as const })));

		expect(world).toEqual({ x: -512, y: -222, width: 1344, height: 777 });
	});

	it("reaches past the far tile of a footprint", () => {
		expect(findWorld([{ col: 0, row: 0, footprint: 1 }], 0)).toEqual({ x: 0, y: 0, ...tileSize });
		expect(findWorld([{ col: 0, row: 0, footprint: 2 }], 0)).toEqual({
			x: -tileSize.width / 2,
			y: 0,
			width: tileSize.width * 2,
			height: tileSize.height * 2,
		});
	});
});
