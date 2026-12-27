import { describe, expect, it } from "vitest";

import { lots, tileSize } from "../lots";
import { findGroundStyle, findWorld } from "../world";

describe("findWorld", () => {
	it("bounds the current lots' drawn footprints and a margin of a tile and a half (#1040)", () => {
		// The footprints span x -320..768 (the order stall to the cow pen) and y 37..592 (the barn to
		// the dairy), widened by 192 px on every side.
		expect(findWorld(lots)).toEqual({ x: -512, y: -155, width: 1472, height: 939 });
	});

	it("reaches past the far tile of a footprint", () => {
		expect(findWorld([{ col: 0, row: 0, footprint: 1 }], [], 0)).toEqual({
			x: 0,
			y: 0,
			...tileSize,
		});
		expect(findWorld([{ col: 0, row: 0, footprint: 2 }], [], 0)).toEqual({
			x: -tileSize.width / 2,
			y: 0,
			width: tileSize.width * 2,
			height: tileSize.height * 2,
		});
	});
	it("widens past the margin to hold a decoration's reach (#1179)", () => {
		const tile = [{ col: 0, row: 0, footprint: 1 as const }];
		const reach = { x: 200, y: -50, width: 10, height: 10 };

		expect(findWorld(tile, [reach], 0)).toEqual({ x: 0, y: -50, width: 210, height: 124 });
	});
});

describe("findGroundStyle", () => {
	const world = findWorld(lots);

	it("draws the ground over the world widened by the bleed on every side (#1038)", () => {
		const style = findGroundStyle(world, "/grass.svg", 300);

		expect([style.left, style.top, style.width, style.height]).toEqual([
			world.x - 300,
			world.y - 300,
			world.width + 600,
			world.height + 600,
		]);
	});

	it("keeps the grass diamonds on the same grid whatever the bleed", () => {
		const origin = (bleed: number) => {
			const style = findGroundStyle(world, "/grass.svg", bleed);
			const [dx = Number.NaN, dy = Number.NaN] =
				String(style.backgroundPosition)
					.split(", ")[0]
					?.split(" ")
					.map((px) => Number.parseFloat(px)) ?? [];
			return { x: Number(style.left) + dx, y: Number(style.top) + dy };
		};

		expect(origin(0)).toEqual({ x: 0, y: 0 });
		expect(origin(123.5)).toEqual({ x: 0, y: 0 });
	});
});
