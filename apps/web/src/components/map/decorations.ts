import type { FarmState } from "@sunny-pastures/sim";

import { defaultArtScale } from "@/client/sprites";
import type { FarmStore } from "@/client/store";
import { sheetLoopTime } from "@/components/ui";

import { findFootprintBox, isOwned, lotPosition, lots, tileSize, type Lot } from "./lots";
import { findRoute, type Route } from "./route";
import type { Rect } from "./world";

// The map's decorations (#1179, admin 16 Dec 2026; #952, admin 17 Dec 2026): the roads, trees,
// stones and props laid out by the admin with the real art on screen. Scenery: they change no rule
// and hold no state, so the tables are data and only "is its owner bought" comes from the farm. A
// prop may be a part of its owner's lot, as a pen's fences are (#952): the lot's picture, whose
// visible pixels its button hit-tests. Pure, so the placement, the road pieces and the depth
// are tested without a layout.

/** A tile on the lots' grid: `col` runs down-right and `row` down-left, in whole tiles. */
export interface Tile {
	readonly col: number;
	readonly row: number;
}

/**
 * The lot a decoration belongs to, by its sprite id, which is also a facility's or pen's content
 * id; #1179 calls it the decoration's building. The order stall is never bought: it is always
 * there (#950, decision 9), and so are its parts.
 */
export type DecorationOwner = "bakery" | "chickenPen" | "cowPen" | "orderStall";

type RoadSurface =
	"cobblestone" | "dirt_brown" | "dirt_yellow" | "stepping_stone" | "terracotta" | "wood";

interface Road {
	readonly surface: RoadSurface;
	/** Shown once its owner is bought; null shows from the start. */
	readonly owner: DecorationOwner | null;
	/** One piece per tile, as the issue's table lists them. */
	readonly tiles: readonly Tile[];
}

interface Prop {
	/** The file in the art's `props/` folder. */
	readonly file: string;
	/** Where its bottom centre stands: a whole number is the middle of a tile, a half its edge. */
	readonly col: number;
	readonly row: number;
	/** The factor on the map's `defaultArtScale`. */
	readonly size: number;
	readonly owner: DecorationOwner | null;
	/** Part of its owner's lot, so it takes the lot's presses (#952); else scenery only. */
	readonly isPart?: true;
	/** Drawn mirrored left to right. */
	readonly isFlipped?: true;
	/** Drawn at this depth, not at its position's: only where a decision puts it out of order. */
	readonly depth?: number;
}

const roadSides = [
	["nw", -1, 0],
	["se", 1, 0],
	["ne", 0, -1],
	["sw", 0, 1],
] as const;

const diagonals = [
	[-1, -1],
	[1, -1],
	[-1, 1],
	[1, 1],
] as const;

/**
 * The roads, from the admin's layout of 17 Dec (#952; #1179 before it): the cobblestones show once
 * the bakery is bought, and every other road from the start, the pens' ground included, so the
 * empty pens hint at what belongs there.
 */
const roads = [
	{
		surface: "cobblestone",
		owner: "bakery",
		tiles: readTiles("5,-2 5,-1 5,0 4,0 3,0 2,0 2,-1 3,-1 4,-1 1,-1"),
	},
	{ surface: "dirt_brown", owner: null, tiles: readTiles("8,0 9,0 9,-1 9,-2 8,-2 8,-1") },
	{ surface: "dirt_yellow", owner: null, tiles: readTiles("5,5 5,6 6,6 6,5") },
	{
		surface: "stepping_stone",
		owner: null,
		tiles: readTiles("5,2 5,1 3,2 4,2 3,3 5,7 6,7 7,7 7,6 7,5 8,5 7,-1 7,-2 -1,4 0,4"),
	},
	{ surface: "terracotta", owner: null, tiles: readTiles("3,4 2,5 3,5 2,6 2,7 1,7 1,6 4,4 4,5") },
	{ surface: "wood", owner: null, tiles: readTiles("9,4 10,4 10,3 9,3 11,3 11,4") },
] as const satisfies readonly Road[];

/**
 * The upright props: #1179's table, less its milk can, and the admin's layout of 17 Dec (#952).
 * Nature and the pieces by the plots and the barn show from the start; the rest wait for their
 * owner. A pen's parts compose it (the pack has no pen building) and the order stall's carrot
 * basket is one of its parts; the other owned props are its decorations, which take no press.
 */
const props = [
	// #1179's table.
	{ file: "crops_sign_1.webp", col: 2.5, row: 1.5, size: 0.73, owner: null },
	{ file: "wood_bench_1.webp", col: 5, row: -1.5, size: 0.48, owner: "bakery" },
	{ file: "tree_6.webp", col: 5, row: -2, size: 1.07, owner: null },
	{ file: "stone_1.webp", col: 6, row: -2.5, size: 0.73, owner: null },
	{ file: "scarecrow_1.webp", col: 6, row: 3, size: 0.73, owner: null },
	// The corner before the grain bin: both stand at col + row 5, where the table's order breaks the
	// tie (#1205), and the bin draws in front of the corner (#1253, admin 18 Dec 2026).
	{ file: "stone_wall_corner_1.webp", col: 1.5, row: 3.5, size: 0.81, owner: null },
	{ file: "grain_bin_1.webp", col: 1, row: 4, size: 0.59, owner: null },
	{ file: "tree_8.webp", col: -1, row: 2, size: 1, owner: null },
	{ file: "stone_3.webp", col: 2, row: -0.5, size: 1, owner: null },
	{ file: "tree_3.webp", col: 1, row: -1, size: 1, owner: null },
	{ file: "stone_2.webp", col: 3, row: 5, size: 1, owner: null },
	{ file: "tree_7.webp", col: -1, row: 6.5, size: 1, owner: null },
	{ file: "tree_3.webp", col: 1, row: 7, size: 1, owner: null },
	{ file: "stone_5.webp", col: 4.5, row: 7, size: 1, owner: null },
	{ file: "tree_4.webp", col: 6, row: 3.5, size: 1, owner: null },
	// The map's, from the layout of 17 Dec.
	{ file: "haystack_1.webp", col: 7.03125, row: -1.96875, size: 0.81, owner: null },
	{ file: "handcart_1.webp", col: 8.5, row: 4.5, size: 1, owner: null },
	{ file: "handcart_1.webp", col: -0.78125, row: -2.03125, size: 1, owner: null },
	// The rock in the chicken pen's bottom corner: under the pen (depth 12) and its herd, though it
	// stands in front of them, so it never hides an animal (#1364).
	{ file: "stone_4.webp", col: 6.75, row: 6.75, size: 0.81, owner: null, depth: 11 },
	{ file: "haystack_1.webp", col: -1.75, row: -1.75, size: 1, owner: null },
	{ file: "water_well_1.webp", col: 3.453125, row: 4.640625, size: 1, owner: null },
	{ file: "tree_1.webp", col: 6.5, row: 0, size: 1, owner: null },
	{ file: "tree_1.webp", col: 7, row: 7, size: 1, owner: null },
	{ file: "tree_1.webp", col: 3.5, row: 5, size: 1, owner: null },
	{ file: "tree_6.webp", col: 9.5, row: 7.5, size: 1, owner: null },
	{ file: "tree_2.webp", col: 4.0625, row: 7.375, size: 1, owner: null },
	{ file: "tree_3.webp", col: 9, row: 0, size: 1, owner: null },
	{ file: "tree_8.webp", col: 9.25, row: -3, size: 1, owner: null },
	{ file: "milk_can_1.webp", col: 10.90625, row: 2.90625, size: 1, owner: null },
	{ file: "straw_cart_1.webp", col: -0.25, row: 3, size: 1, owner: null },
	{ file: "tree_3.webp", col: 4.25, row: 4.25, size: 1, owner: null },
	{ file: "tree_2.webp", col: 2, row: -0.25, size: 1, owner: null },
	{ file: "handcart_1.webp", col: 1.75, row: 8.25, size: 1, owner: null },
	{ file: "lettuce_crate_1.webp", col: 2.40625, row: 7.78125, size: 0.8, owner: null },
	{ file: "filled_sack_1.webp", col: 2.25, row: 7.25, size: 1, owner: null },
	// The bakery's: the well by its cobblestones.
	{ file: "water_well_1.webp", col: 0.921875, row: -0.640625, size: 1, owner: "bakery" },
	// The chicken pen's parts, then its decorations.
	{
		file: "grain_bin_1.webp",
		col: 5.78125,
		row: 5.09375,
		size: 0.9,
		owner: "chickenPen",
		isPart: true,
	},
	{
		file: "feed_trough_1.webp",
		col: 5.15625,
		row: 6.46875,
		size: 0.99,
		owner: "chickenPen",
		isPart: true,
	},
	{
		file: "haystack_1.webp",
		col: 6.9375,
		row: 5.375,
		size: 0.89,
		owner: "chickenPen",
		isPart: true,
	},
	{ file: "empty_sack_1.webp", col: 6, row: 6.75, size: 0.66, owner: "chickenPen", isPart: true },
	{
		file: "filled_sack_1.webp",
		col: 4.90625,
		row: 5.53125,
		size: 1,
		owner: "chickenPen",
		isPart: true,
	},
	{ file: "stone_wall_straight_1.webp", col: 4.9375, row: 6.4375, size: 0.81, owner: "chickenPen" },
	{ file: "water_tank_1.webp", col: 4.734375, row: 5.234375, size: 1, owner: "chickenPen" },
	// The cow pen's parts, then its decorations.
	{
		file: "stone_wall_corner_1.webp",
		col: 8.875,
		row: -0.1875,
		size: 0.9,
		owner: "cowPen",
		isPart: true,
	},
	{ file: "wooden_fence_1.webp", col: 6.5, row: -0.5, size: 1, owner: "cowPen", isPart: true },
	{
		file: "wooden_fence_1.webp",
		col: 6.59375,
		row: -1.28125,
		size: 1,
		owner: "cowPen",
		isPart: true,
	},
	{
		file: "wooden_fence_1.webp",
		col: 7.75,
		row: -2.25,
		size: 1,
		owner: "cowPen",
		isPart: true,
		isFlipped: true,
	},
	{ file: "feed_trough_1.webp", col: 7, row: -1, size: 0.9, owner: "cowPen", isPart: true },
	{
		file: "pitchfork_1.webp",
		col: 7.6875,
		row: -2.1875,
		size: 0.66,
		owner: "cowPen",
		isPart: true,
	},
	{ file: "manure_pile_1.webp", col: 9.25, row: -2, size: 1, owner: "cowPen" },
	{ file: "straw_cart_1.webp", col: 8.34375, row: 0.40625, size: 1, owner: "cowPen" },
	{ file: "milk_can_1.webp", col: 6.09375, row: -0.21875, size: 0.98, owner: "cowPen" },
	{ file: "hay_storehouse_2.webp", col: 7, row: -3.5, size: 1, owner: "cowPen", isFlipped: true },
	// The order stall's part.
	{
		file: "carrot_basket_1.webp",
		col: 1.8125,
		row: 5.9375,
		size: 0.7,
		owner: "orderStall",
		isPart: true,
	},
] as const satisfies readonly Prop[];

/** One picture the map draws as scenery: a road piece or a prop. */
export interface Decoration {
	/** Unique on the map: the file and where it stands. */
	readonly key: string;
	/** The file under the art base URL, `roads/…` or `props/…`. */
	readonly path: string;
	/** A road lies flat under every lot; a prop stands upright among them. */
	readonly isFlat: boolean;
	/** Where the art's bottom centre stands, in px from the content's origin. */
	readonly x: number;
	readonly y: number;
	/** The factor its real art is drawn at, on its natural size. */
	readonly scale: number;
	/** Its stacking order among the lots' `lotDepth`; null for a road, which lies under them. */
	readonly depth: number | null;
	readonly owner: DecorationOwner | null;
	/** A part of its owner's lot, which takes the lot's presses on its visible pixels (#952). */
	readonly isPart: boolean;
	readonly isFlipped: boolean;
}

/**
 * The piece a road tile needs, from which of its neighbours have the same surface (#1179): sides
 * in the order `nw` (col-1), `se` (col+1), `ne` (row-1), `sw` (row+1); `surface` when all eight
 * neighbours match. An end is named for the side that joins the road. `road` holds one surface's
 * tiles only, so each surface joins only its own kind.
 */
export function nameRoadPiece(road: readonly Tile[], tile: Tile): string {
	const has = (dc: number, dr: number) =>
		road.some(({ col, row }) => col === tile.col + dc && row === tile.row + dr);
	const sides = roadSides.filter(([, dc, dr]) => has(dc, dr)).map(([side]) => side);
	const names = sides.join("_");
	switch (sides.length) {
		case 0:
			return "isolated";
		case 1:
			return `end_${names}`;
		case 2:
			return names === "nw_se" || names === "ne_sw" ? `straight_${names}` : `corner_${names}`;
		case 3:
			return `junction_t_${names}`;
		default:
			return diagonals.every(([dc, dr]) => has(dc, dr)) ? "surface" : `cross_${names}`;
	}
}

/**
 * Every decoration on the map, roads first, each where the issue's tables put it (#1179). The
 * props follow in order of their exact `col + row` (#1205): two props with the same rounded depth
 * share a z-index, so the browser draws the later one on top, and that must be the nearer one, not
 * whichever the table lists last. A stable sort, so equal sums keep the table's order.
 */
export const decorations: readonly Decoration[] = [
	...roads.flatMap((road) => road.tiles.map((tile) => placeRoadPiece(road, tile))),
	...roads.flatMap(placeRoadFills),
	...props.toSorted((a, b) => a.col + a.row - (b.col + b.row)).map(placeProp),
];

/** `lot`'s parts: the props that compose it, as a pen's fences do (#952), in drawing order. */
export function listLotParts(lot: Lot): readonly Decoration[] {
	return decorations.filter((each) => each.isPart && each.owner === lot.sprite);
}

/** A layer of the map's decorations: the roads lie under the lots, the props stand among them. */
export type DecorationLayer = "roads" | "props";

/**
 * The selector for which owners are bought, read through `useFarmShallow`: plain booleans, so a
 * clock tick that buys nothing redraws no decoration (ADR-0010, section 4). None before the farm
 * loads. Read from the farm's owned lists, so it adds nothing to the sim or the saved farm.
 */
export function selectOwnersBought({ predicted }: FarmStore): Record<DecorationOwner, boolean> {
	return {
		bakery: isBought("bakery", predicted),
		chickenPen: isBought("chickenPen", predicted),
		cowPen: isBought("cowPen", predicted),
		orderStall: isBought("orderStall", predicted),
	};
}

/** The decorations `layer` draws when `bought` says which owners are bought. */
export function listShownDecorations(
	layer: DecorationLayer,
	bought: Readonly<Record<DecorationOwner, boolean>>,
): readonly Decoration[] {
	return decorations.filter(
		(each) => each.isFlat === (layer === "roads") && (each.owner === null || bought[each.owner]),
	);
}

/**
 * How far `decoration`'s art may reach on the map, in px, for the world's edge (#1179): a road's
 * tile, or a prop's square of a tile's width × its size above where it stands. The real art's size
 * is only known once it loads, so this is the bound the world keeps in view.
 */
export function findDecorationReach(decoration: Decoration): Rect {
	const side = tileSize.width * (decoration.isFlat ? 1 : decoration.scale / defaultArtScale);
	const height = decoration.isFlat ? tileSize.height : side;
	return { x: decoration.x - side / 2, y: decoration.y - height, width: side, height };
}

/**
 * An owner is found by its lot, whose sprite id is the owner's content id. The order stall is
 * there once the farm loads: the farm holds no stall to buy (#950, decision 9).
 */
function isBought(owner: DecorationOwner, farm: FarmState | null): boolean {
	const lot = lots.find((each) => each.sprite === owner);
	if (farm === null || lot === undefined) return false;

	return lot.kind === "orderStall" || isOwned(lot, farm);
}

/** A road piece lies on its tile, bottom centre on the tile's bottom corner, as a lot's art does. */
function placeRoadPiece(road: Road, tile: Tile): Decoration {
	const path = `roads/road_${road.surface}_${nameRoadPiece(road.tiles, tile)}_1.webp`;
	return {
		key: `${path}@${String(tile.col)},${String(tile.row)}`,
		path,
		isFlat: true,
		...findPoint(tile.col + 0.5, tile.row + 0.5),
		scale: defaultArtScale,
		depth: null,
		owner: road.owner,
		isPart: false,
		isFlipped: false,
	};
}

/**
 * A 2×2 patch of one road draws four corner pieces, whose inner curves leave a hole of grass
 * where they meet: the pack has no piece for that point. A surface piece centred on it covers
 * each tile's inner quarter only, so the patch keeps its rounded edge (#952, admin 17 Dec 2026).
 * One for each tile whose neighbours down-right, down-left and below are of the road too, drawn
 * after every piece: its middle is the tile's bottom corner, so it stands on (col+1, row+1)'s middle.
 */
function placeRoadFills(road: Road): Decoration[] {
	const has = (col: number, row: number) =>
		road.tiles.some((tile) => tile.col === col && tile.row === row);
	const path = `roads/road_${road.surface}_surface_1.webp`;
	return road.tiles
		.filter(({ col, row }) => has(col + 1, row) && has(col, row + 1) && has(col + 1, row + 1))
		.map(({ col, row }) => ({
			key: `${path}@fill${String(col)},${String(row)}`,
			path,
			isFlat: true,
			...findPoint(col + 1, row + 1),
			scale: defaultArtScale,
			depth: null,
			owner: road.owner,
			isPart: false,
			isFlipped: false,
		}));
}

/**
 * A prop stands with its bottom centre on its position. Its depth is its position's `col + row`,
 * rounded down: a lot's depth is its front tile's sum, so a prop on a half tile stacks over the lot
 * it stands in front of, and the map draws props after the lots, so a tie goes to the prop. Never
 * below 0, where the lots start: a negative z-index would draw it under the grass (#952). A prop's
 * own `depth` wins over all that.
 */
function placeProp(prop: Prop): Decoration {
	const path = `props/${prop.file}`;
	return {
		key: `${path}@${String(prop.col)},${String(prop.row)}`,
		path,
		isFlat: false,
		...findPoint(prop.col, prop.row),
		scale: defaultArtScale * prop.size,
		depth: prop.depth ?? Math.max(0, Math.floor(prop.col + prop.row)),
		owner: prop.owner,
		isPart: prop.isPart ?? false,
		isFlipped: prop.isFlipped ?? false,
	};
}

/**
 * Tiles as a layout lists them: `col,row` pairs, one space apart. A malformed pair throws, so a
 * typo in a table fails the module's load, and every test with it.
 */
function readTiles(list: string): Tile[] {
	return list.split(" ").map((pair) => {
		const [col, row, extra] = pair.split(",").map(Number);
		if (col === undefined || row === undefined || extra !== undefined || !isFinite(col + row)) {
			throw new Error(`The tile "${pair}" is not a column and a row, as "5,-2" is.`);
		}

		return { col, row };
	});
}

/** A grid point in px: half a tile from the top left of the tile's box, its middle. */
function findPoint(col: number, row: number): { x: number; y: number } {
	const { x, y } = lotPosition({ col, row });
	return { x: x + tileSize.width / 2, y: y + tileSize.height / 2 };
}

/** A point in a lot's own box, in px from its footprint box's top left. */
export interface LotPoint {
	readonly x: number;
	readonly y: number;
}

/** An animal the pens show (#1238): its sheets are `animals/<pen's folder>/<kind>-….webp`. */
export type AnimalKind = "chicken" | "chick" | "rooster" | "cow";

/** One animal on a pen's stage: its bottom centre, in the lot's own box. */
export interface StagedAnimal extends LotPoint {
	readonly kind: AnimalKind;
	/** Its drawn width and height, one cell of its sheet, in px. */
	readonly size: number;
	/** Faces left: the sheets face right, so it is drawn mirrored. */
	readonly isFlipped: boolean;
	/** How far into its sheets' cycle it starts, as a share of it, so a herd never moves in step. */
	readonly offset: number;
	/** Its loop of rests and walks, from this spot and back, in the lot's own box (#1321). */
	readonly route: Route;
}

/** Where a pen's animals stand and where its feed bubble waits, in the lot's own box (#1263). */
export interface PenStage {
	/** The spots of the pen's own animals, by slot; their number is the most the pen shows. */
	readonly animals: readonly StagedAnimal[];
	/** The animals it shows beside its own whenever it is bought, which take no press (#1238). */
	readonly extras: readonly StagedAnimal[];
	/** The feed bubble's tail: over the trough, 0.3 of the trough's height down from its top. */
	readonly trough: LotPoint;
}

/**
 * Each kind's drawn cell, as a factor on the 128 px cell of the 21 Dec export (#1320's proposal for
 * the admin to tune). The pack draws every animal on one canvas, so a cow's factor is far larger
 * than a chicken's; `SheetSprite` fits any cell size to it, so a re-export needs no change here.
 */
const animalScales = {
	chicken: 0.3,
	chick: 0.18,
	rooster: 0.34,
	cow: 0.7,
} as const satisfies Record<AnimalKind, number>;

/**
 * Each kind's stride: the px it walks while its walk sheet plays once (#1321's proposal for the admin
 * to tune). By the sheet's loop, so the feet keep to the ground when `sheetLoopTime` is tuned. At
 * its 1.5 s a chicken walks 8 px a second, a chick, small and quick, 11 and a cow 10.
 */
const strides = {
	chicken: 12,
	chick: 16.5,
	rooster: 13,
	cow: 15,
} as const satisfies Record<AnimalKind, number>;

/** The export's cell side, in px (#1238, "The export"). */
const exportCell = 128;

/**
 * Each pen's spots, as `col,row` grid points with `<` for one that faces left, and the bubble's
 * place. The spots are #1320's, spread out along `col - row` in #1364, for the admin to tune: the
 * herd draws at its pen lot's depth, over the pen's props of lower depth and under those of the same
 * depth or more, so each spot's `col + row` lies between the sums of the props it stands in front
 * of and those it stands behind: 10.875 to 12.3125 in the chicken pen (the grain bin to the
 * haystack), 6 to 7.25 in the cow pen (the trough and the front fence to the manure pile). In the
 * chicken pen a spot whose animal overlaps the trough stays in front of it, from 11.625; the ones
 * further back stand clear to its right. The bubble's lift is 0.7 of the trough part's drawn
 * height (`proto.js`, `.cue` over `feed_trough_1`): 482 px at 1/6, × 0.99 in the chicken pen and
 * × 0.9 in the cow pen.
 * The areas are where the animals' feet may walk (#1321), each inside the pen, clear of its parts
 * and within the same depths, so an animal keeps its order with them all along its route. An animal
 * keeps to the first area that holds its spot: no one convex area holds the chicken pen's, which
 * stand on both sides of the trough's corner, so it has its back yard and the strip in front.
 */
const penStages = {
	chickenPen: {
		animals: readSpots("chicken", "5.17,6.48 <6.07,5.63 <5.51,5.41 5.48,6.2 5.85,6.01"),
		extras: [...readSpots("rooster", "<5.82,5.1"), ...readSpots("chick", "5.78,5.36 <6.12,5.96")],
		areas: [
			readTiles("5.475,5.425 5.95,4.95 6.225,4.925 6.4,5.65 6.15,6.1"),
			readTiles("5.147,6.487 6.27,5.37 6.375,5.675 6.225,6.025 5.65,6.4"),
		],
		trough: { col: 5.15625, row: 6.46875, lift: 0.7 * (482 / 6) * 0.99 },
	},
	cowPen: {
		animals: readSpots("cow", "<8.11,-1.71 7.46,-0.86 8.13,-0.93"),
		extras: [],
		areas: [readTiles("7.175,-1.075 8.2,-2.1 8.35,-1.85 8.36,-1.14 7.91,-0.69 7.46,-0.76")],
		trough: { col: 7, row: -1, lift: 0.7 * (482 / 6) * 0.9 },
	},
} as const satisfies Record<"chickenPen" | "cowPen", PenLayout>;

/** A pen's stage as the table lists it: grid points, and the bubble's lift over the trough in px. */
interface PenLayout {
	readonly animals: readonly Spot[];
	readonly extras: readonly Spot[];
	/** The walkable areas' corners, clockwise on screen: `findRoute`'s areas. */
	readonly areas: readonly (readonly Tile[])[];
	readonly trough: Tile & { readonly lift: number };
}

/** A pen lot's stage; null for any other lot. */
export function findPenStage(lot: Lot): PenStage | null {
	if (lot.sprite !== "chickenPen" && lot.sprite !== "cowPen") return null;

	const { animals, extras, areas, trough } = penStages[lot.sprite];
	const box = findFootprintBox(lot);
	const local = (col: number, row: number): LotPoint => {
		const { x, y } = findPoint(col, row);
		return { x: x - box.x, y: y - box.y };
	};
	const walkable = areas.map((area) => area.map(({ col, row }) => local(col, row)));
	// One count over both lists, so no two of a pen's animals start at the same point of the cycle.
	const stand = (spot: Spot, index: number): StagedAnimal => ({
		...local(spot.col, spot.row),
		kind: spot.kind,
		size: exportCell * animalScales[spot.kind],
		isFlipped: spot.isFlipped,
		// 0.19 of the cycle keeps neighbours apart in it and out of step in their loops (0.19 × 8 is
		// about 1.5 of them), with no randomness.
		offset: (index * 0.19) % 1,
		route: findRoute({
			seed: lot.index * 100 + index,
			start: local(spot.col, spot.row),
			areas: walkable,
			stride: strides[spot.kind],
			loopTime: sheetLoopTime,
		}),
	});
	const { x, y } = local(trough.col, trough.row);
	return {
		animals: animals.map(stand),
		extras: extras.map((spot, i) => stand(spot, animals.length + i)),
		trough: { x, y: y - trough.lift },
	};
}

/** A spot on a pen's stage: a grid point, the kind standing there and which way it faces. */
interface Spot extends Tile {
	readonly kind: AnimalKind;
	readonly isFlipped: boolean;
}

/** `kind`'s spots as a stage lists them: `readTiles`' pairs, each with `<` when it faces left. */
function readSpots(kind: AnimalKind, list: string): Spot[] {
	const pairs = list.split(" ");
	return readTiles(pairs.map((pair) => pair.replace(/^</, "")).join(" ")).map((tile, i) => ({
		...tile,
		kind,
		isFlipped: pairs[i]?.startsWith("<") ?? false,
	}));
}
