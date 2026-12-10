import { describe, expect, it } from "vitest";

import { lots, tileSize } from "../lots";
import { findWorld } from "../world";

describe("findWorld", () => {
	it("bounds the current lots' footprints and a 3-tile margin as a screen-aligned rectangle", () => {
		// The footprints cover cols 0..8 and rows 0..4, so the world's tiles are cols -3..11 and rows
		// -3..7: tile (-3, 7) is its left corner, (11, -3) its right, (-3, -3) its top, (11, 7) its bottom.
		expect(findWorld(lots)).toEqual({ x: -640, y: -222, width: 1664, height: 962 });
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
