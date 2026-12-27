import { describe, expect, it } from "vitest";

import {
	decorations,
	findDecorationReach,
	findPenStage,
	listLotParts,
	listShownDecorations,
	nameRoadPiece,
	type DecorationOwner,
	type StagedAnimal,
	type Tile,
} from "../decorations";
import { findFootprintBox, lotDepth, lots, tileSize } from "../lots";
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

/** No owner bought, as before the farm loads. */
const noneBought = { bakery: 0, chickenPen: 0, cowPen: 0, dairy: 0, orderStall: 0 } as const;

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

/** The tiles of each road surface and owner, read back from the decorations' keys. */
function readRoads(): Record<string, string> {
	const roads: Record<string, string[]> = {};
	for (const each of decorations.filter((one) => one.isFlat && !isFill(one))) {
		const [, surface = ""] =
			/^roads\/road_(.+?)_(?:isolated|end|straight|corner|junction|cross|surface)/.exec(
				each.path,
			) ?? [];
		const name = `${surface} (${each.owner ?? "map"})`;
		roads[name] = [...(roads[name] ?? []), each.key.split("@")[1] ?? ""];
	}
	return Object.fromEntries(Object.entries(roads).map(([name, tiles]) => [name, tiles.join(" ")]));
}

function isFill(decoration: { key: string }): boolean {
	return decoration.key.includes("@fill");
}

/** The props of one owner, its lot's parts or not, as `file@col,row` keys. */
function listProps(owner: DecorationOwner | null, isPart: boolean): string[] {
	return decorations
		.filter((each) => !each.isFlat && each.owner === owner && each.isPart === isPart)
		.map((each) => each.key.replace(/^props\//, ""))
		.sort();
}

describe("decorations", () => {
	it("lays the roads of the admin's layouts of 17 and 24 Dec, the cobblestones the bakery's (#952, #1497)", () => {
		expect(readRoads()).toEqual({
			"cobblestone (bakery)": "5,-2 5,-1 5,0 4,0 3,0 2,0 2,-1 3,-1 4,-1 1,-1",
			"dirt_brown (map)": "8,0 9,0 9,-1 9,-2 8,-2 8,-1",
			"dirt_yellow (map)": "5,5 5,6 6,6 6,5",
			"stepping_stone (map)": "5,2 5,1 3,2 4,2 3,3 5,7 6,7 7,7 7,6 7,5 8,5 9,5 7,-1 7,-2 -1,4 0,4",
			"terracotta (map)": "3,4 2,5 3,5 2,6 2,7 1,7 1,6 4,4 4,5",
			"wood (map)": "9,4 10,4 10,3 9,3 11,3 11,4 11,2 10,2 9,2",
		});
	});

	it("fills each point four tiles of one road share with its surface piece, over the pieces", () => {
		const fills = decorations.filter(isFill);
		const lastPiece = decorations.findLastIndex((each) => each.isFlat && !isFill(each));

		expect(fills.map((each) => each.key.split("@")[1]).sort()).toEqual(
			[
				"fill1,6",
				"fill2,-1",
				"fill3,-1",
				"fill3,4",
				"fill4,-1",
				"fill5,5",
				"fill8,-1",
				"fill8,-2",
				"fill9,2",
				"fill10,2",
				"fill9,3",
				"fill10,3",
			].sort(),
		);
		expect(decorations.findIndex(isFill)).toBeGreaterThan(lastPiece);
		// Tile (5, 5)'s bottom corner is the fill's middle, so its bottom stands on tile (6, 6)'s middle.
		const yellow = findDecoration("roads/road_dirt_yellow_surface_1.webp@fill5,5");
		expect([yellow.x, yellow.y, yellow.owner]).toEqual([64, 481, null]);
	});

	it("asks for exactly these art files, every road piece the tables need included (#1179)", () => {
		// The one place that pins each file's name: the admin checks it against the pack, so a
		// misnamed piece (a wrong side order, say) fails here, not as a 404 on the map (#952).
		const files = [...new Set(decorations.map((each) => each.path))].sort();

		expect(files).toEqual([
			"props/carrot_basket_1.webp",
			"props/crops_sign_1.webp",
			"props/empty_sack_1.webp",
			"props/feed_trough_1.webp",
			"props/filled_sack_1.webp",
			"props/grain_bin_1.webp",
			"props/handcart_1.webp",
			"props/hay_bale_1.webp",
			"props/hay_storehouse_2.webp",
			"props/haystack_1.webp",
			"props/lettuce_crate_1.webp",
			"props/manure_pile_1.webp",
			"props/milk.webp",
			"props/milk_can_1.webp",
			"props/onion_sack_1.webp",
			"props/pitchfork_1.webp",
			"props/scarecrow_1.webp",
			"props/stone_1.webp",
			"props/stone_2.webp",
			"props/stone_3.webp",
			"props/stone_4.webp",
			"props/stone_5.webp",
			"props/stone_wall_corner_1.webp",
			"props/stone_wall_straight_1.webp",
			"props/straw_cart_1.webp",
			"props/tree_1.webp",
			"props/tree_2.webp",
			"props/tree_3.webp",
			"props/tree_4.webp",
			"props/tree_6.webp",
			"props/tree_7.webp",
			"props/tree_8.webp",
			"props/wash_tub_1.webp",
			"props/water_tank_1.webp",
			"props/water_well_1.webp",
			"props/wood_bench_1.webp",
			"props/wooden_fence_1.webp",
			"roads/road_cobblestone_corner_nw_ne_1.webp",
			"roads/road_cobblestone_corner_se_ne_1.webp",
			"roads/road_cobblestone_end_se_1.webp",
			"roads/road_cobblestone_end_sw_1.webp",
			"roads/road_cobblestone_junction_t_nw_ne_sw_1.webp",
			"roads/road_cobblestone_junction_t_nw_se_ne_1.webp",
			"roads/road_cobblestone_junction_t_nw_se_sw_1.webp",
			"roads/road_cobblestone_surface_1.webp",
			"roads/road_dirt_brown_corner_nw_ne_1.webp",
			"roads/road_dirt_brown_corner_nw_sw_1.webp",
			"roads/road_dirt_brown_corner_se_ne_1.webp",
			"roads/road_dirt_brown_corner_se_sw_1.webp",
			"roads/road_dirt_brown_junction_t_nw_ne_sw_1.webp",
			"roads/road_dirt_brown_junction_t_se_ne_sw_1.webp",
			"roads/road_dirt_brown_surface_1.webp",
			"roads/road_dirt_yellow_corner_nw_ne_1.webp",
			"roads/road_dirt_yellow_corner_nw_sw_1.webp",
			"roads/road_dirt_yellow_corner_se_ne_1.webp",
			"roads/road_dirt_yellow_corner_se_sw_1.webp",
			"roads/road_dirt_yellow_surface_1.webp",
			"roads/road_stepping_stone_corner_nw_ne_1.webp",
			"roads/road_stepping_stone_corner_se_sw_1.webp",
			"roads/road_stepping_stone_end_ne_1.webp",
			"roads/road_stepping_stone_end_nw_1.webp",
			"roads/road_stepping_stone_end_se_1.webp",
			"roads/road_stepping_stone_end_sw_1.webp",
			"roads/road_stepping_stone_straight_ne_sw_1.webp",
			"roads/road_stepping_stone_straight_nw_se_1.webp",
			"roads/road_terracotta_corner_nw_ne_1.webp",
			"roads/road_terracotta_corner_nw_sw_1.webp",
			"roads/road_terracotta_corner_se_ne_1.webp",
			"roads/road_terracotta_corner_se_sw_1.webp",
			"roads/road_terracotta_junction_t_nw_ne_sw_1.webp",
			"roads/road_terracotta_junction_t_nw_se_ne_1.webp",
			"roads/road_terracotta_surface_1.webp",
			"roads/road_wood_corner_nw_ne_1.webp",
			"roads/road_wood_corner_nw_sw_1.webp",
			"roads/road_wood_corner_se_ne_1.webp",
			"roads/road_wood_corner_se_sw_1.webp",
			"roads/road_wood_junction_t_nw_ne_sw_1.webp",
			"roads/road_wood_junction_t_nw_se_ne_1.webp",
			"roads/road_wood_junction_t_nw_se_sw_1.webp",
			"roads/road_wood_junction_t_se_ne_sw_1.webp",
			"roads/road_wood_surface_1.webp",
		]);
	});

	it("composes each pen from its own parts, and gives it decorations that take no press (#952)", () => {
		expect(listProps("chickenPen", true)).toEqual([
			"empty_sack_1.webp@6,6.75",
			"feed_trough_1.webp@5.15625,6.46875",
			"filled_sack_1.webp@4.90625,5.53125",
			"filled_sack_1.webp@5.015625,5.3125",
			"filled_sack_1.webp@5.140625,5.5",
			"grain_bin_1.webp@5.78125,5.09375",
			"haystack_1.webp@6.9375,5.375",
		]);
		expect(listProps("cowPen", true)).toEqual([
			"feed_trough_1.webp@7,-1",
			"haystack_1.webp@6.96875,-0.28125",
			"haystack_1.webp@7.03125,-1.96875",
			"pitchfork_1.webp@7.6875,-2.1875",
			"stone_wall_corner_1.webp@8.875,-0.1875",
			"wooden_fence_1.webp@6.5,-0.5",
			"wooden_fence_1.webp@6.59375,-1.28125",
			"wooden_fence_1.webp@7.75,-2.25",
		]);
		expect(listProps("chickenPen", false)).toEqual([
			"stone_wall_straight_1.webp@4.9375,6.4375",
			"water_tank_1.webp@4.734375,5.234375",
		]);
		expect(listProps("cowPen", false)).toEqual([
			"hay_storehouse_2.webp@7,-3.5",
			"manure_pile_1.webp@9.25,-2",
			"milk_can_1.webp@6.09375,-0.21875",
			"straw_cart_1.webp@8.34375,0.40625",
		]);
	});

	it("makes the carrot basket a part of the order stall, and the well by the cobblestones the bakery's", () => {
		expect(listProps("orderStall", true)).toEqual(["carrot_basket_1.webp@1.8125,5.9375"]);
		expect(listProps("bakery", false)).toEqual([
			"water_well_1.webp@0.921875,-0.640625",
			"wood_bench_1.webp@5,-1.5",
		]);
		expect(listProps("bakery", true)).toEqual([]);
	});

	it("composes the dairy from its storehouse, grain bin and milk, beside its cans and tub (#1497)", () => {
		expect(listProps("dairy", true)).toEqual([
			"grain_bin_1.webp@10.28125,4.171875",
			"hay_storehouse_2.webp@9.75,4.625",
			"milk.webp@9.6875,3.71875",
		]);
		expect(listProps("dairy", false)).toEqual([
			"milk_can_1.webp@9.6875,2.25",
			"milk_can_1.webp@9.96875,2.140625",
			"wash_tub_1.webp@11.03125,3.796875",
		]);
	});

	it("draws each of the dairy corner's props at its size, flip and depth in the layout (#1497)", () => {
		// The issue's table: the file and position, `size`, flipped, depth, and whose it is.
		const layout = [
			["hay_storehouse_2.webp@9.75,4.625", 1, false, 14, "dairy"],
			["grain_bin_1.webp@10.28125,4.171875", 0.66, true, 15, "dairy"],
			["milk.webp@9.6875,3.71875", 0.43, false, 16, "dairy"],
			["milk_can_1.webp@9.6875,2.25", 1, false, 14, "dairy"],
			["milk_can_1.webp@9.96875,2.140625", 0.81, false, 14, "dairy"],
			["wash_tub_1.webp@11.03125,3.796875", 1, false, 14, "dairy"],
			["handcart_1.webp@11.71875,1.421875", 1, true, 13, null],
			["wood_bench_1.webp@11.078125,2.34375", 0.81, true, 14, null],
			["stone_wall_straight_1.webp@11.546875,2.359375", 1.1, true, 13, null],
			["stone_wall_straight_1.webp@9.875,2.390625", 1, true, 12, null],
			["hay_bale_1.webp@10.1875,1.53125", 1, true, 11, null],
			["haystack_1.webp@12.140625,2.1875", 1, false, 14, null],
			["onion_sack_1.webp@11.71875,2.515625", 0.66, false, 15, null],
			["empty_sack_1.webp@11.21875,4.421875", 1, true, 15, null],
			["tree_3.webp@9.265625,2.4375", 1, false, 13, null],
			["stone_1.webp@8.5625,3.171875", 1, false, 11, null],
			["tree_1.webp@12.421875,2.625", 1, false, 15, null],
		] as const;

		for (const [key, size, isFlipped, depth, owner] of layout) {
			const { scale, ...drawn } = findDecoration(`props/${key}`);
			expect(drawn, key).toMatchObject({ isFlipped, depth, owner });
			expect(scale, key).toBeCloseTo(size / 2, 10);
		}
	});

	it("adds each trough upgrade's prop to its pen, at its size and depth in the layout (#1241)", () => {
		const listPenProps = (sizes: Partial<Record<DecorationOwner, number>>) =>
			listShownDecorations("props", { ...noneBought, ...sizes })
				.filter((each) => each.owner === "chickenPen" || each.owner === "cowPen")
				.map((each) => each.key.replace(/^props\//, ""));
		// The issue's first table: the file and position, `size`, depth, its pen and the trough size
		// that brings it, and whether it takes the pen's presses.
		const layout = [
			["filled_sack_1.webp@5.140625,5.5", 0.8, 11, "chickenPen", 2, true],
			["filled_sack_1.webp@5.015625,5.3125", 0.8, 11, "chickenPen", 3, true],
			["haystack_1.webp@6.96875,-0.28125", 0.65, 6, "cowPen", 1, true],
			["haystack_1.webp@7.03125,-1.96875", 0.81, 4, "cowPen", 2, true],
			["straw_cart_1.webp@8.34375,0.40625", 1, 8, "cowPen", 3, false],
		] as const;

		for (const [key, size, depth, owner, from, isPart] of layout) {
			const { scale, ...drawn } = findDecoration(`props/${key}`);
			expect(drawn, key).toMatchObject({ isFlipped: false, depth, owner, isPart });
			expect(scale, key).toBeCloseTo(size / 2, 10);
			expect(listPenProps({ [owner]: from - 1 }), key).not.toContain(key);
			expect(listPenProps({ [owner]: from }), key).toContain(key);
		}
		// The second table: the props that only change their order.
		expect(findDecoration("props/tree_1.webp@6.5,0").depth).toBe(8);
		expect(findDecoration("props/haystack_1.webp@6.9375,5.375").depth).toBe(11);
		expect(findDecoration("props/empty_sack_1.webp@6,6.75").depth).toBe(11);
		// Nothing else waits for an upgrade, and each size keeps the smaller ones' props.
		const countProps = (owner: DecorationOwner) =>
			[0, 1, 2, 3].map((size) => listPenProps({ [owner]: size }).length);
		expect(countProps("chickenPen")).toEqual([0, 7, 8, 9]);
		expect(countProps("cowPen")).toEqual([0, 10, 11, 12]);
	});

	it("draws the map's own props from the start, less the two the dairy's layout removes (#1497)", () => {
		const mapProps = listProps(null, false);

		expect(mapProps).toHaveLength(42);
		expect(mapProps).not.toContain("milk_can_1.webp@10.90625,2.90625");
		expect(mapProps).not.toContain("handcart_1.webp@8.5,4.5");
		expect(mapProps).not.toContain("milk_can_1.webp@9.5,-0.5");
		expect(mapProps).toContain("stone_1.webp@6,-2.5");
	});

	it("lists a lot's parts: the cow pen's eight, the stall's basket, none for the barn", () => {
		expect(listLotParts(findLot("Cow pen")).map((each) => each.key)).toHaveLength(8);
		expect(listLotParts(findLot("Order stall")).map((each) => each.key)).toEqual([
			"props/carrot_basket_1.webp@1.8125,5.9375",
		]);
		expect(listLotParts(findLot("Barn"))).toEqual([]);
	});

	it("mirrors the props the layout flips, and no other", () => {
		const flipped = decorations.filter((each) => each.isFlipped).map((each) => each.key);

		expect(flipped.sort()).toEqual([
			"props/empty_sack_1.webp@11.21875,4.421875",
			"props/grain_bin_1.webp@10.28125,4.171875",
			"props/handcart_1.webp@11.71875,1.421875",
			"props/hay_bale_1.webp@10.1875,1.53125",
			"props/hay_storehouse_2.webp@7,-3.5",
			"props/stone_wall_straight_1.webp@11.546875,2.359375",
			"props/stone_wall_straight_1.webp@9.875,2.390625",
			"props/wood_bench_1.webp@11.078125,2.34375",
			"props/wooden_fence_1.webp@7.75,-2.25",
		]);
	});

	it("draws 54 road pieces, 12 fills and 72 props, each with its own key", () => {
		expect(decorations.filter((each) => each.isFlat && !isFill(each))).toHaveLength(54);
		expect(decorations.filter(isFill)).toHaveLength(12);
		expect(decorations.filter((each) => !each.isFlat)).toHaveLength(72);
		expect(new Set(decorations.map((each) => each.key)).size).toBe(138);
	});

	it("stands a road piece on its tile's bottom corner, at 1/2", () => {
		const piece = findDecoration("roads/road_cobblestone_junction_t_nw_se_ne_1.webp@3,0");

		// Tile (3, 0)'s box is x 192..320, y 111..185.
		expect([piece.x, piece.y, piece.scale, piece.depth]).toEqual([256, 185, 1 / 2, null]);
	});

	it("stands a prop's bottom centre on its position, at its size × 1/2", () => {
		const sign = findDecoration("props/crops_sign_1.webp@2.5,1.5");
		const tree = findDecoration("props/tree_7.webp@-1,6.5");

		// 2.5,1.5 is tile (2, 1)'s bottom corner; -1,6.5 half a tile in front of tile (-1, 6)'s middle.
		expect([sign.x, sign.y]).toEqual([128, 185]);
		expect(sign.scale).toBeCloseTo(0.73 / 2, 10);
		expect([tree.x, tree.y]).toEqual([-416, 240.5]);
		expect(tree.scale).toBeCloseTo(1 / 2, 10);
	});

	it("never stacks a prop under the grass, however far behind the map's top corner it stands", () => {
		// -1.75 + -1.75 rounds to -4: a negative z-index would draw it under the ground's layer.
		expect(findDecoration("props/haystack_1.webp@-1.75,-1.75").depth).toBe(0);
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
		// Every owner bought and both troughs at their largest, so every prop is drawn, in the order the
		// map draws them.
		const shown = listShownDecorations("props", {
			bakery: 1,
			chickenPen: 3,
			cowPen: 3,
			dairy: 1,
			orderStall: 1,
		});

		it("draws the bench in front of tree_6, though both round to depth 3", () => {
			const keys = shown.map((each) => each.key);
			const bench = keys.indexOf("props/wood_bench_1.webp@5,-1.5");
			const tree = keys.indexOf("props/tree_6.webp@5,-2");

			expect(findDecoration("props/wood_bench_1.webp@5,-1.5").depth).toBe(3);
			expect(findDecoration("props/tree_6.webp@5,-2").depth).toBe(3);
			expect(bench).toBeGreaterThan(tree);
		});

		it("draws grain_bin_1 in front of the stone wall corner by the barn, at the same exact depth (#1253)", () => {
			const keys = shown.map((each) => each.key);
			const corner = keys.indexOf("props/stone_wall_corner_1.webp@1.5,3.5");
			const bin = keys.indexOf("props/grain_bin_1.webp@1,4");

			// Both still draw.
			expect(corner).toBeGreaterThanOrEqual(0);
			expect(bin).toBeGreaterThanOrEqual(0);
			// Both stand at col + row 5.0, so the stable sort keeps the table's order between them.
			expect(findDecoration("props/stone_wall_corner_1.webp@1.5,3.5").depth).toBe(5);
			expect(findDecoration("props/grain_bin_1.webp@1,4").depth).toBe(5);
			expect(bin).toBeGreaterThan(corner);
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
		expect(
			findDecorationReach(findDecoration("roads/road_cobblestone_junction_t_nw_se_ne_1.webp@3,0")),
		).toEqual({ x: 192, y: 111, width: 128, height: 74 });
	});

	it("widens the world only up, for the haystack and handcart behind the barn (#952)", () => {
		const lotsWorld = findWorld(lots);
		const world = findWorld(lots, decorations.map(findDecorationReach));

		// The haystack at -1.75,-1.75 reaches highest: 65.5 px over the lots' top edge.
		expect(world).toEqual({ ...lotsWorld, y: lotsWorld.y - 65.5, height: lotsWorld.height + 65.5 });
	});
});

describe("findPenStage", () => {
	const lotOf = (sprite: string) => lots.find((lot) => lot.sprite === sprite);
	const pens = ["chickenPen", "cowPen"] as const;
	const stageOf = (sprite: string) => {
		const lot = lotOf(sprite);
		const stage = lot === undefined ? null : findPenStage(lot);
		if (lot === undefined || stage === null) throw new Error(`There is no ${sprite} stage.`);

		return { lot, stage, herd: stage.animals };
	};
	/** A grid point's `col + row` from its y in the content: `findPoint` puts it (sum + 1) half tiles down. */
	const readSum = (y: number) => y / (tileSize.height / 2) - 1;

	/** Points all along an animal's route, 11 to a leg: a rest's are one point. */
	const readWalk = ({ route: { legs } }: StagedAnimal) =>
		legs.flatMap((from, i) => {
			const to = legs[i + 1] ?? legs[0] ?? from;
			return Array.from({ length: 11 }, (_, step) => ({
				x: from.x + ((to.x - from.x) * step) / 10,
				y: from.y + ((to.y - from.y) * step) / 10,
			}));
		});

	it("stands 5 white chickens, and nothing else, and the bubble inside the chicken pen (#1320)", () => {
		const { stage } = stageOf("chickenPen");
		expect(stage.animals.map((each) => each.kind)).toEqual(Array(5).fill("chicken"));
		// The first patch's middle, (5.360625, 6.38625), from the box at (-64, 370): 128 × 74 px per tile.
		expect(stage.animals[0]?.route.legs[0]?.x).toBeCloseTo(62.36);
		expect(stage.animals[0]?.route.legs[0]?.y).toBeCloseTo(101.63375);
		// The trough at (5.15625, 6.46875), lifted 0.7 of its 79.5 px height.
		expect(stage.trough.x).toBeCloseTo(44);
		expect(stage.trough.y).toBeCloseTo(97.125 - 55.67, 1);
	});

	it("stands up to 3 cows in the cow pen", () => {
		const { stage } = stageOf("cowPen");
		expect(stage.animals.map((each) => each.kind)).toEqual(["cow", "cow", "cow"]);
		// The first patch's middle, (7.418125, -0.844375), from the box at (512, 185).
		expect(stage.animals[0]?.route.legs[0]?.x).toBeCloseTo((7.418125 + 0.844375) * 64 + 64 - 512);
		expect(stage.animals[0]?.route.legs[0]?.y).toBeCloseTo((7.418125 - 0.844375) * 37 + 37 - 185);
	});

	it("starts every animal in the middle of its patch, moved as the layout says (#1241)", () => {
		// Each patch's middle before the layout, then how far it moves, in tiles.
		const moves = {
			chickenPen: [
				[5.595, 6.355, -0.234375, 0.03125],
				[5.8875, 5.1025, 0.03125, 0.28125],
				[5.925, 5.975, -0.0625, 0.03125],
				[5.5575, 5.4325, -0.15625, 0.125],
				[6.3, 5.65, 0.03125, 0.03125],
			],
			cowPen: [
				[7.1525, -0.5475, 0.265625, -0.296875],
				[8.125, -1.775, -0.5, -0.125],
				[7.825, -0.975, 0.53125, -0.359375],
			],
		} as const;
		for (const pen of pens) {
			const { lot, herd } = stageOf(pen);
			const box = findFootprintBox(lot);
			expect(herd).toHaveLength(moves[pen].length);
			for (const [slot, [col, row, right, left]] of moves[pen].entries()) {
				const start = herd[slot]?.route.legs[0];
				// 128 × 74 px per tile, from the map's origin.
				expect((start?.x ?? 0) + box.x).toBeCloseTo((col + right - row - left) * 64 + 64);
				expect((start?.y ?? 0) + box.y).toBeCloseTo((col + right + row + left) * 37 + 37);
			}
		}
	});

	it("draws each kind at its scale on the 128 px cell: a cow far bigger than a chicken", () => {
		const [chicken] = stageOf("chickenPen").herd;
		const [cow] = stageOf("cowPen").herd;
		expect([chicken?.size, cow?.size]).toEqual([128 * 0.3, 128 * 0.6]);
	});

	it("keeps every animal inside its pen's diamond as it walks, each from its own spot and offset", () => {
		for (const pen of pens) {
			const { lot, herd } = stageOf(pen);
			const box = findFootprintBox(lot);
			for (const { x, y } of herd.flatMap(readWalk)) {
				// Inside the diamond: its distances from the box's middle, as fractions, sum to under 1.
				const across = Math.abs(x - box.width / 2) / (box.width / 2);
				const down = Math.abs(y - box.height / 2) / (box.height / 2);
				expect(across + down).toBeLessThan(1);
			}
			const starts = herd.map(
				({ route: { legs } }) => `${String(legs[0]?.x)},${String(legs[0]?.y)}`,
			);
			expect(new Set(starts).size).toBe(herd.length);
			const offsets = herd.map((each) => each.offset);
			expect(new Set(offsets).size).toBe(herd.length);
			// Shares of the loop.
			expect(Math.max(...offsets)).toBeLessThan(1);
		}
	});

	it("keeps every animal, as it walks, in front of the props drawn under the herd and behind the rest, but where the layout says otherwise (#1241)", () => {
		// The herd draws at its lot's depth, so a prop of lower depth is under it and one of the same
		// depth or more over it (the props draw after the lots): each animal's feet must agree with every
		// prop whose art may reach it sideways. The pairs that don't, by the animal's number: the layout
		// puts the haystack, the empty sack and the rock (#1364) under the chickens, and brings
		// chicken 4 and cows 1 and 2 near the edge of a prop that they stand a little behind.
		const outOfOrder = new Set<string>();
		for (const pen of pens) {
			const { lot, herd } = stageOf(pen);
			const top = findFootprintBox(lot).y;
			// Every prop, the pen's or not.
			const props = decorations.filter((each) => !each.isFlat);
			for (const [slot, animal] of herd.entries()) {
				const { size } = animal;
				for (const { x, y } of readWalk(animal)) {
					const feet = readSum(top + y);
					const left = findFootprintBox(lot).x + x - size / 2;
					const near = props.filter((prop) => {
						const reach = findDecorationReach(prop);
						return reach.x < left + size && left < reach.x + reach.width;
					});
					for (const prop of near) {
						const isUnder = (prop.depth ?? 0) < lotDepth(lot);
						const sum = readSum(prop.y);
						const isInOrder = isUnder ? sum <= feet : sum >= feet;
						if (!isInOrder) outOfOrder.add(`${pen} ${String(slot + 1)}: ${prop.key}`);
					}
				}
			}
		}
		expect([...outOfOrder].sort()).toEqual([
			"chickenPen 1: props/empty_sack_1.webp@6,6.75",
			"chickenPen 1: props/stone_4.webp@6.75,6.75",
			"chickenPen 2: props/haystack_1.webp@6.9375,5.375",
			"chickenPen 2: props/stone_4.webp@6.75,6.75",
			"chickenPen 3: props/empty_sack_1.webp@6,6.75",
			"chickenPen 3: props/stone_4.webp@6.75,6.75",
			"chickenPen 4: props/empty_sack_1.webp@6,6.75",
			"chickenPen 4: props/feed_trough_1.webp@5.15625,6.46875",
			"chickenPen 4: props/stone_4.webp@6.75,6.75",
			"chickenPen 5: props/haystack_1.webp@6.9375,5.375",
			"chickenPen 5: props/stone_4.webp@6.75,6.75",
			"cowPen 1: props/haystack_1.webp@6.96875,-0.28125",
			"cowPen 2: props/feed_trough_1.webp@7,-1",
		]);
	});

	it("keeps every animal in its pen's depth band as it walks, cow 2 at the back (#1364, #1321, #1241)", () => {
		const bands = { chickenPen: [10.875, 12.3125], cowPen: [6, 7.25] } as const;
		for (const pen of pens) {
			const { lot, herd } = stageOf(pen);
			for (const [slot, animal] of herd.entries()) {
				const back = pen === "cowPen" && slot === 1 ? 5.55 : bands[pen][0];
				for (const { y } of readWalk(animal)) {
					const feet = readSum(findFootprintBox(lot).y + y);
					expect(feet).toBeGreaterThanOrEqual(back);
					expect(feet).toBeLessThanOrEqual(bands[pen][1]);
				}
			}
		}
	});

	it("walks no animal over the pen's props, each a diamond half its art's bound wide (#1321)", () => {
		for (const pen of pens) {
			const { lot, herd } = stageOf(pen);
			const box = findFootprintBox(lot);
			// Its base, seen from above: the diamond whose front corner is where the prop stands.
			const bases = decorations
				.filter((each) => each.owner === pen)
				.map((each) => ({ ...each, half: findDecorationReach(each).width / 4 }));
			for (const { x, y } of herd.flatMap(readWalk)) {
				for (const { key, half, ...base } of bases) {
					const tall = (half * tileSize.height) / tileSize.width;
					const across = Math.abs(box.x + x - base.x) / half;
					const down = Math.abs(box.y + y - (base.y - tall)) / tall;
					expect(across + down, `${pen} ${key}`).toBeGreaterThanOrEqual(1);
				}
			}
		}
	});

	it("never lets two animals cover each other, but for the two pairs the layout brings together (#1241)", () => {
		// The drawn animal's width and height as shares of its cell, measured on the art: narrower than
		// the cell. Two are clear of each other when a body fits between their feet, across or down.
		const bodies = { chickenPen: [0.55, 0.69], cowPen: [0.73, 0.71] } as const;
		// How much of a body's height a pair may cover at the worst point of their walks: about a fifth
		// for chickens 2 and 5, about a third for cows 2 and 3.
		const allowed: Readonly<Record<string, number>> = {
			"chickenPen 2+5": 0.24,
			"cowPen 2+3": 0.31,
		};
		for (const pen of pens) {
			const { herd } = stageOf(pen);
			const [width, height] = bodies[pen];
			const walks = herd.map((each) => ({ size: each.size, points: readWalk(each) }));
			for (const [i, { size, points }] of walks.entries()) {
				for (const [j, other] of walks.entries()) {
					if (j <= i) continue;

					const pair = `${pen} ${String(i + 1)}+${String(j + 1)}`;
					const covers = points.flatMap(({ x, y }) =>
						other.points
							.filter((each) => Math.abs(x - each.x) < size * width)
							.map((each) => 1 - Math.abs(y - each.y) / (size * height)),
					);
					expect(Math.max(0, ...covers), pair).toBeLessThanOrEqual(allowed[pair] ?? 0);
				}
			}
		}
	});

	it("stands a pen's first two animals apart, so a new pen is never crowded", () => {
		for (const [pen, gap] of [
			["chickenPen", 85],
			// 81 px since the layout of 25 Dec (#1241).
			["cowPen", 80],
		] as const) {
			const [a, b] = stageOf(pen).herd.map((each) => each.route.legs[0]);
			expect(Math.abs((a?.x ?? 0) - (b?.x ?? 0))).toBeGreaterThan(gap);
		}
	});

	it("draws the rock in the chicken pen's corner under the herd, so it hides none (#1364)", () => {
		const rock = findDecoration("props/stone_4.webp@6.75,6.75");
		expect(rock.depth).toBeLessThan(lotDepth(stageOf("chickenPen").lot));
	});

	it("gives no two animals the same route, and walks a cow quicker than a chicken", () => {
		const herd = pens.flatMap((pen) => stageOf(pen).herd);
		expect(new Set(herd.map((each) => each.route.duration)).size).toBe(herd.length);
		const speedOf = (kind: string) => {
			const [, from, to] = herd.find((each) => each.kind === kind)?.route.legs ?? [];
			if (from === undefined || to === undefined) throw new Error(`No ${kind} walks.`);

			return Math.hypot(to.x - from.x, to.y - from.y) / (to.at - from.at);
		};
		expect(speedOf("cow")).toBeGreaterThan(speedOf("chicken"));
	});

	it("gives every other lot none", () => {
		expect(findPenStage(lotOf("feedMill") ?? lots[0])).toBeNull();
	});
});
