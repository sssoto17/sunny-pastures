import { describe, expect, it } from "vitest";

import {
	decorations,
	findDecorationReach,
	listShownDecorations,
	nameRoadPiece,
	type Tile,
} from "../decorations";
import { lotDepth, lots } from "../lots";
import { findWorld } from "../world";

/** The tiles of a surface, as the issue writes them ("5,0 · 4,0"). */
function readTiles(cell: string): Tile[] {
	return cell.split(" · ").map((tile) => {
		const [col = Number.NaN, row = Number.NaN] = tile.split(",").map(Number);
		return { col, row };
	});
}

function findDecoration(key: string) {
	const decoration = decorations.find((each) => each.key === key);
	if (decoration === undefined) throw new Error(`There is no decoration ${key}.`);

	return decoration;
}

function findLot(label: string) {
	const lot = lots.find((each) => each.label === label);
	if (lot === undefined) throw new Error(`There is no lot called ${label}.`);

	return lot;
}

describe("nameRoadPiece", () => {
	it("names every cobblestone tile in the issue's table (#1179)", () => {
		const road = readTiles("5,0 · 4,0 · 3,0 · 5,-2 · 5,-1");

		expect(road.map((tile) => nameRoadPiece(road, tile))).toEqual([
			"corner_nw_ne",
			"straight_nw_se",
			"end_se",
			"end_sw",
			"straight_ne_sw",
		]);
	});

	it("names every dirt tile in the issue's table", () => {
		const road = readTiles("8,0 · 9,0 · 9,-1 · 9,-2");

		expect(road.map((tile) => nameRoadPiece(road, tile))).toEqual([
			"end_se",
			"corner_nw_ne",
			"straight_ne_sw",
			"end_sw",
		]);
	});

	it("names every stepping stone in the issue's table", () => {
		const road = readTiles("5,2 · 5,1 · 3,2 · 4,2 · 3,3");

		expect(road.map((tile) => nameRoadPiece(road, tile))).toEqual([
			"corner_nw_ne",
			"end_sw",
			"corner_se_sw",
			"straight_nw_se",
			"end_ne",
		]);
	});

	it("names a lone tile, a T, a cross and a tile with all eight neighbours", () => {
		const middle = { col: 0, row: 0 };
		const plus = readTiles("0,0 · -1,0 · 1,0 · 0,-1 · 0,1");
		const square = readTiles("-1,-1 · 1,-1 · -1,1 · 1,1").concat(plus);

		expect(nameRoadPiece([middle], middle)).toBe("isolated");
		expect(nameRoadPiece(plus.slice(0, 4), middle)).toBe("junction_t_nw_se_ne");
		expect(nameRoadPiece(plus, middle)).toBe("cross_nw_se_ne_sw");
		expect(nameRoadPiece(square, middle)).toBe("surface");
	});
});

describe("decorations", () => {
	it("asks for exactly these art files, every road piece the tables need included (#1179)", () => {
		const files = [...new Set(decorations.map((each) => each.path))].sort();

		expect(files).toEqual([
			"props/crops_sign_1.webp",
			"props/grain_bin_1.webp",
			"props/milk_can_1.webp",
			"props/scarecrow_1.webp",
			"props/stone_1.webp",
			"props/stone_2.webp",
			"props/stone_3.webp",
			"props/stone_5.webp",
			"props/stone_wall_corner_1.webp",
			"props/tree_3.webp",
			"props/tree_4.webp",
			"props/tree_6.webp",
			"props/tree_7.webp",
			"props/tree_8.webp",
			"props/wood_bench_1.webp",
			"roads/road_cobblestone_corner_nw_ne_1.webp",
			"roads/road_cobblestone_end_se_1.webp",
			"roads/road_cobblestone_end_sw_1.webp",
			"roads/road_cobblestone_straight_ne_sw_1.webp",
			"roads/road_cobblestone_straight_nw_se_1.webp",
			"roads/road_dirt_brown_corner_nw_ne_1.webp",
			"roads/road_dirt_brown_end_se_1.webp",
			"roads/road_dirt_brown_end_sw_1.webp",
			"roads/road_dirt_brown_straight_ne_sw_1.webp",
			"roads/road_stepping_stone_corner_nw_ne_1.webp",
			"roads/road_stepping_stone_corner_se_sw_1.webp",
			"roads/road_stepping_stone_end_ne_1.webp",
			"roads/road_stepping_stone_end_sw_1.webp",
			"roads/road_stepping_stone_straight_nw_se_1.webp",
		]);
	});

	it("draws 14 road pieces and 16 props, tree_3 twice, each with its own key", () => {
		expect(decorations.filter((each) => each.isFlat)).toHaveLength(14);
		expect(decorations.filter((each) => !each.isFlat)).toHaveLength(16);
		expect(new Set(decorations.map((each) => each.key)).size).toBe(30);
	});

	it("stands a road piece on its tile's bottom corner, at 1/6", () => {
		const piece = findDecoration("roads/road_cobblestone_end_se_1.webp@3,0");

		// Tile (3, 0)'s box is x 192..320, y 111..185.
		expect([piece.x, piece.y, piece.scale, piece.depth]).toEqual([256, 185, 1 / 6, null]);
	});

	it("stands a prop's bottom centre on its position, at its size × 1/6", () => {
		const sign = findDecoration("props/crops_sign_1.webp@2.5,1.5");
		const tree = findDecoration("props/tree_7.webp@-1,6.5");

		// 2.5,1.5 is tile (2, 1)'s bottom corner; -1,6.5 half a tile in front of tile (-1, 6)'s middle.
		expect([sign.x, sign.y]).toEqual([128, 185]);
		expect(sign.scale).toBeCloseTo(0.73 / 6, 10);
		expect([tree.x, tree.y]).toEqual([-416, 240.5]);
		expect(tree.scale).toBeCloseTo(1 / 6, 10);
	});

	it("ties the cobblestones and the bench to the bakery and the milk can to the cow pen", () => {
		const tied = (owner: string) =>
			decorations
				.filter((each) => each.owner === owner)
				.map((each) => each.key)
				.sort();

		expect(tied("bakery")).toEqual([
			"props/wood_bench_1.webp@5,-1.5",
			"roads/road_cobblestone_corner_nw_ne_1.webp@5,0",
			"roads/road_cobblestone_end_se_1.webp@3,0",
			"roads/road_cobblestone_end_sw_1.webp@5,-2",
			"roads/road_cobblestone_straight_ne_sw_1.webp@5,-1",
			"roads/road_cobblestone_straight_nw_se_1.webp@4,0",
		]);
		expect(tied("cowPen")).toEqual(["props/milk_can_1.webp@9.5,-0.5"]);
		expect(decorations.filter((each) => each.owner === null)).toHaveLength(23);
	});

	it("stacks a prop over the lot it stands in front of and under the lot in front of it", () => {
		const scarecrow = findDecoration("props/scarecrow_1.webp@6,3");
		const stone = findDecoration("props/stone_2.webp@3,5");

		expect(scarecrow.depth).toBe(9);
		expect(scarecrow.depth).toBeGreaterThan(lotDepth(findLot("Plot 6")));
		expect(stone.depth).toBe(8);
		expect(stone.depth).toBeLessThan(lotDepth(findLot("Chicken pen")));
		expect(findDecoration("props/stone_1.webp@6,-2.5").depth).toBe(3);
	});

	describe("the props' drawing order (#1205)", () => {
		// Every owner bought, so every prop is drawn, in the order the map draws them.
		const shown = listShownDecorations("props", { bakery: true, cowPen: true });

		it("draws the bench in front of tree_6, though both round to depth 3", () => {
			const keys = shown.map((each) => each.key);
			const bench = keys.indexOf("props/wood_bench_1.webp@5,-1.5");
			const tree = keys.indexOf("props/tree_6.webp@5,-2");

			expect(findDecoration("props/wood_bench_1.webp@5,-1.5").depth).toBe(3);
			expect(findDecoration("props/tree_6.webp@5,-2").depth).toBe(3);
			expect(bench).toBeGreaterThan(tree);
		});

		it("draws the nearer of every two props with the same rounded depth later", () => {
			// A prop's `y` is `(col + row)` × half a tile's height plus a constant, so it orders the
			// props by their exact `col + row`.
			const pairs = shown.flatMap((first, i) =>
				shown.slice(i + 1).map((later) => [first, later] as const),
			);
			const ties = pairs.filter(([first, later]) => first.depth === later.depth);

			expect(ties.length).toBeGreaterThan(0);
			for (const [first, later] of ties) expect(later.y).toBeGreaterThanOrEqual(first.y);
		});
	});

	it("bounds a prop's art by a tile's width × its size above it, and a road by its tile", () => {
		expect(findDecorationReach(findDecoration("props/tree_7.webp@-1,6.5"))).toEqual({
			x: -480,
			y: 112.5,
			width: 128,
			height: 128,
		});
		expect(findDecorationReach(findDecoration("roads/road_cobblestone_end_se_1.webp@3,0"))).toEqual(
			{ x: 192, y: 111, width: 128, height: 74 },
		);
	});

	it("fits every decoration's reach inside the world the lots already make, so no edge moves", () => {
		expect(findWorld(lots, decorations.map(findDecorationReach))).toEqual(findWorld(lots));
	});
});
