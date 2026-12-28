import { currentContent, findNextUpgrade, type FarmState } from "@sunny-pastures/sim";

import { defaultArtScale, spriteManifest } from "@/client/sprites";
import type { FarmStore } from "@/client/store";
import { sheetLoopTime, type Walk } from "@/components/ui";

import { findFootprintBox, isOwned, lotPosition, lots, tileSize, type Lot } from "./lots";
import { findRoute } from "./route";
import type { Rect } from "./world";

// The map's decorations (#1179, admin 16 Dec 2026; #952, admin 17 Dec 2026): the roads, trees,
// stones and props laid out by the admin with the real art on screen. Scenery: they change no rule
// and hold no state, so the tables are data and only "is its owner bought", and for a pen "how
// large is its trough" (#1241), comes from the farm. A prop may be a part of its owner's lot, as a
// pen's fences are (#952): the lot's picture, whose visible pixels its button hit-tests. Pure, so
// the placement, the road pieces and the depth are tested without a layout.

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
export type DecorationOwner = "bakery" | "chickenPen" | "cowPen" | "dairy" | "orderStall";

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
	/** Shown from this size of its pen's trough, which starts at 1 (#1241). @default 1 */
	readonly troughSize?: 2 | 3;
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
 * The roads, from the admin's layouts of 17 Dec (#952; #1179 before it) and 24 Dec (#1497):
 * the cobblestones show once the bakery is bought, and every other road from the start, the pens'
 * ground included, so the empty pens hint at what belongs there.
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
		tiles: readTiles("5,2 5,1 3,2 4,2 3,3 5,7 6,7 7,7 7,6 7,5 8,5 9,5 7,-1 7,-2 -1,4 0,4"),
	},
	{ surface: "terracotta", owner: null, tiles: readTiles("3,4 2,5 3,5 2,6 2,7 1,7 1,6 4,4 4,5") },
	{
		surface: "wood",
		owner: null,
		tiles: readTiles("9,4 10,4 10,3 9,3 11,3 11,4 11,2 10,2 9,2"),
	},
] as const satisfies readonly Road[];

/**
 * The upright props: #1179's table, less its milk can, and the admin's layouts of 17 Dec (#952) and
 * 24 Dec, the dairy's corner (#1497). Nature and the pieces by the plots and the barn show from
 * the start; the rest wait for their owner, and a pen's extra feed for its trough's upgrades
 * (#1241). A pen's and the dairy's parts compose it (the pack has neither building) and the order
 * stall's carrot basket is one of its parts; the other owned props are its decorations, which take
 * no press.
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
	{ file: "handcart_1.webp", col: -0.78125, row: -2.03125, size: 1, owner: null },
	// The rock in the chicken pen's bottom corner: under the pen (depth 12) and its herd, though it
	// stands in front of them, so it never hides an animal (#1364).
	{ file: "stone_4.webp", col: 6.75, row: 6.75, size: 0.81, owner: null, depth: 11 },
	{ file: "haystack_1.webp", col: -1.75, row: -1.75, size: 1, owner: null },
	{ file: "water_well_1.webp", col: 3.453125, row: 4.640625, size: 1, owner: null },
	// The flower, in front of the cow pen's first haystack (#1241).
	{ file: "tree_1.webp", col: 6.5, row: 0, size: 1, owner: null, depth: 8 },
	{ file: "tree_1.webp", col: 7, row: 7, size: 1, owner: null },
	{ file: "tree_1.webp", col: 3.5, row: 5, size: 1, owner: null },
	{ file: "tree_6.webp", col: 9.5, row: 7.5, size: 1, owner: null },
	{ file: "tree_2.webp", col: 4.0625, row: 7.375, size: 1, owner: null },
	{ file: "tree_3.webp", col: 9, row: 0, size: 1, owner: null },
	{ file: "tree_8.webp", col: 9.25, row: -3, size: 1, owner: null },
	{ file: "straw_cart_1.webp", col: -0.25, row: 3, size: 1, owner: null },
	{ file: "tree_3.webp", col: 4.25, row: 4.25, size: 1, owner: null },
	{ file: "tree_2.webp", col: 2, row: -0.25, size: 1, owner: null },
	{ file: "handcart_1.webp", col: 1.75, row: 8.25, size: 1, owner: null },
	{ file: "lettuce_crate_1.webp", col: 2.40625, row: 7.78125, size: 0.8, owner: null },
	{ file: "filled_sack_1.webp", col: 2.25, row: 7.25, size: 1, owner: null },
	// The map's by the dairy, there before it is bought (#1497, admin 24 Dec 2026).
	{ file: "handcart_1.webp", col: 11.71875, row: 1.421875, size: 1, owner: null, isFlipped: true },
	{
		file: "wood_bench_1.webp",
		col: 11.078125,
		row: 2.34375,
		size: 0.81,
		owner: null,
		isFlipped: true,
		depth: 14,
	},
	{
		file: "stone_wall_straight_1.webp",
		col: 11.546875,
		row: 2.359375,
		size: 1.1,
		owner: null,
		isFlipped: true,
	},
	{
		file: "stone_wall_straight_1.webp",
		col: 9.875,
		row: 2.390625,
		size: 1,
		owner: null,
		isFlipped: true,
	},
	{ file: "hay_bale_1.webp", col: 10.1875, row: 1.53125, size: 1, owner: null, isFlipped: true },
	{ file: "haystack_1.webp", col: 12.140625, row: 2.1875, size: 1, owner: null },
	{ file: "onion_sack_1.webp", col: 11.71875, row: 2.515625, size: 0.66, owner: null, depth: 15 },
	{
		file: "empty_sack_1.webp",
		col: 11.21875,
		row: 4.421875,
		size: 1,
		owner: null,
		isFlipped: true,
	},
	{ file: "tree_3.webp", col: 9.265625, row: 2.4375, size: 1, owner: null, depth: 13 },
	{ file: "stone_1.webp", col: 8.5625, row: 3.171875, size: 1, owner: null },
	{ file: "tree_1.webp", col: 12.421875, row: 2.625, size: 1, owner: null },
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
		depth: 11,
	},
	{
		file: "empty_sack_1.webp",
		col: 6,
		row: 6.75,
		size: 0.66,
		owner: "chickenPen",
		isPart: true,
		depth: 11,
	},
	{
		file: "filled_sack_1.webp",
		col: 4.90625,
		row: 5.53125,
		size: 1,
		owner: "chickenPen",
		isPart: true,
	},
	// A feed sack for each trough upgrade (#1241, admin 25 Dec 2026), at 11 so both sort in front
	// of the first sack.
	{
		file: "filled_sack_1.webp",
		col: 5.140625,
		row: 5.5,
		size: 0.8,
		owner: "chickenPen",
		troughSize: 2,
		isPart: true,
		depth: 11,
	},
	{
		file: "filled_sack_1.webp",
		col: 5.015625,
		row: 5.3125,
		size: 0.8,
		owner: "chickenPen",
		troughSize: 3,
		isPart: true,
		depth: 11,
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
	// Its hay (#1241, admin 25 Dec 2026): a haystack from the start, one at the back with the first
	// trough upgrade and the straw cart, a decoration, with the second.
	{
		file: "haystack_1.webp",
		col: 6.96875,
		row: -0.28125,
		size: 0.65,
		owner: "cowPen",
		isPart: true,
	},
	{
		file: "haystack_1.webp",
		col: 7.03125,
		row: -1.96875,
		size: 0.81,
		owner: "cowPen",
		troughSize: 2,
		isPart: true,
		depth: 4,
	},
	{
		file: "straw_cart_1.webp",
		col: 8.34375,
		row: 0.40625,
		size: 1,
		owner: "cowPen",
		troughSize: 3,
	},
	{ file: "manure_pile_1.webp", col: 9.25, row: -2, size: 1, owner: "cowPen" },
	{ file: "milk_can_1.webp", col: 6.09375, row: -0.21875, size: 0.98, owner: "cowPen" },
	{ file: "hay_storehouse_2.webp", col: 7, row: -3.5, size: 1, owner: "cowPen", isFlipped: true },
	// The dairy's parts, the storehouse its building, then its decorations (#1497).
	{ file: "hay_storehouse_2.webp", col: 9.75, row: 4.625, size: 1, owner: "dairy", isPart: true },
	{
		file: "grain_bin_1.webp",
		col: 10.28125,
		row: 4.171875,
		size: 0.66,
		owner: "dairy",
		isPart: true,
		isFlipped: true,
		depth: 15,
	},
	{
		file: "milk.webp",
		col: 9.6875,
		row: 3.71875,
		size: 0.43,
		owner: "dairy",
		isPart: true,
		depth: 16,
	},
	{ file: "milk_can_1.webp", col: 9.6875, row: 2.25, size: 1, owner: "dairy", depth: 14 },
	{ file: "milk_can_1.webp", col: 9.96875, row: 2.140625, size: 0.81, owner: "dairy", depth: 14 },
	{ file: "wash_tub_1.webp", col: 11.03125, row: 3.796875, size: 1, owner: "dairy" },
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
	/** The least of its owner's `OwnerSizes` it shows at: 1, or its trough size (#1241). */
	readonly fromSize: number;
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

/** `lot`'s parts, shown or not: the props that compose it (#952), in drawing order. */
export function listLotParts(lot: Lot): readonly Decoration[] {
	return decorations.filter((each) => each.isPart && each.owner === lot.sprite);
}

/** The parts `lot` shows at `sizes`: a pen's sack or haystack waits for its trough upgrade (#1241). */
export function listShownParts(lot: Lot, sizes: OwnerSizes): readonly Decoration[] {
	return listLotParts(lot).filter((part) => isShown(part, sizes));
}

/** The parts `lot` shows as soon as it is bought, before any trough upgrade: its ghost (#1241). */
export function listFirstParts(lot: Lot): readonly Decoration[] {
	return listLotParts(lot).filter((part) => part.fromSize === 1);
}

/**
 * The part that is `lot`'s own picture, as the dairy's storehouse is (#1497): the one drawn from the
 * file its sprite names. Null for a lot whose sprite is none of its parts.
 */
export function findPicturePart(lot: Lot): Decoration | null {
	const path = `${spriteManifest[lot.sprite].name}.webp`;
	return listLotParts(lot).find((part) => part.path === path) ?? null;
}

/**
 * Whether `lot`'s parts are all it is drawn as once bought: a pen's (#952), and the dairy's, whose
 * picture is one of them (#1497). The order stall's basket stands beside its own picture.
 */
export function isComposed(lot: Lot): boolean {
	return lot.kind === "pen" || findPicturePart(lot) !== null;
}

/** A layer of the map's decorations: the roads lie under the lots, the props stand among them. */
export type DecorationLayer = "roads" | "props";

/** Each owner's size: 0 until it is bought, then 1, or for a pen its trough's size (#1241). */
export type OwnerSizes = Readonly<Record<DecorationOwner, number>>;

/**
 * The selector for the owners' sizes, read through `useFarmShallow`: plain numbers, so a clock tick
 * that buys nothing redraws no decoration (ADR-0010, section 4). All 0 before the farm loads. Read
 * from the farm's owned lists, so it adds nothing to the sim or the saved farm.
 */
export function selectOwnerSizes({ predicted }: FarmStore): OwnerSizes {
	return {
		bakery: findOwnerSize("bakery", predicted),
		chickenPen: findOwnerSize("chickenPen", predicted),
		cowPen: findOwnerSize("cowPen", predicted),
		dairy: findOwnerSize("dairy", predicted),
		orderStall: findOwnerSize("orderStall", predicted),
	};
}

/**
 * The selector for the keys of the pictures whose building has a job running, read through
 * `useFarmShallow`: they breathe as a building in its lot's button does (#1144, #1497).
 */
export function selectWorkingPictures({ predicted }: FarmStore): readonly string[] {
	return lots.flatMap((lot) => {
		const facility = lot.kind === "facility" ? predicted?.facilities[lot.index] : null;
		const isWorking = facility?.jobs.some((job) => job.status === "running") === true;
		const picture = isWorking ? findPicturePart(lot) : null;
		return picture === null ? [] : [picture.key];
	});
}

/** The decorations `layer` draws when the owners have these `sizes`. */
export function listShownDecorations(
	layer: DecorationLayer,
	sizes: OwnerSizes,
): readonly Decoration[] {
	return decorations.filter((each) => each.isFlat === (layer === "roads") && isShown(each, sizes));
}

/**
 * What arrives in `layer` as bought owners grow from `before` to `after` (#1527): what the upgrade
 * adds, and the pen's trough itself, which is the larger one now. Buying an owner brings none of it.
 */
export function listGrownDecorations(
	layer: DecorationLayer,
	before: OwnerSizes,
	after: OwnerSizes,
): readonly Decoration[] {
	return listShownDecorations(layer, after).filter(
		({ owner, fromSize, path }) =>
			owner !== null &&
			before[owner] >= 1 &&
			after[owner] > before[owner] &&
			(fromSize > before[owner] || path === troughPath),
	);
}

const troughPath = "props/feed_trough_1.webp";

function isShown({ owner, fromSize }: Decoration, sizes: OwnerSizes): boolean {
	return owner === null || sizes[owner] >= fromSize;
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
function findOwnerSize(owner: DecorationOwner, farm: FarmState | null): number {
	const lot = lots.find((each) => each.sprite === owner);
	if (farm === null || lot === undefined) return 0;
	if (lot.kind === "pen") return findTroughSize(farm, lot.index);

	return lot.kind === "orderStall" || isOwned(lot, farm) ? 1 : 0;
}

/** A pen's trough size: 1 and one more for each upgrade bought (MUST-06.3); 0 until it is bought. */
function findTroughSize(farm: FarmState, index: number): number {
	const owned = farm.pens[index] ?? null;
	const pen = currentContent.pens[index];
	if (owned === null || pen === undefined) return 0;

	// The step it buys next is the size it has: the first upgrade is step 1. None is left at the top.
	const next = findNextUpgrade(pen, owned, "trough");
	return next?.step ?? pen.upgrades.trough.length + 1;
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
		fromSize: 1,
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
			fromSize: 1,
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
		fromSize: prop.troughSize ?? 1,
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

/** An animal the pens show (#1238): its sheets are `animals/<kind>/<kind>-….webp`. */
export type AnimalKind = "chicken" | "cow";

/** One animal on a pen's stage. */
export interface StagedAnimal {
	readonly kind: AnimalKind;
	/** Its drawn width and height, one cell of its sheet, in px. */
	readonly size: number;
	/** How far into its sheets' loop it starts, as a share of it, so a herd never moves in step. */
	readonly offset: number;
	/** Its loop of rests and walks, from its spot and back, in the lot's own box (#1321). */
	readonly route: Walk;
}

/** Where a pen's animals stand and where its feed bubble waits, in the lot's own box (#1263). */
export interface PenStage {
	/** The spots of the pen's own animals, by slot; their number is the most the pen shows. */
	readonly animals: readonly StagedAnimal[];
	/** The feed bubble's tail: over the trough, 0.3 of the trough's height down from its top. */
	readonly trough: LotPoint;
}

/**
 * Each kind's drawn cell, as a factor on the 128 px cell of the 21 Dec export (#1320's proposal for
 * the admin to tune). The pack draws every animal on one canvas, so a cow's factor is far larger
 * than a chicken's; `SheetSprite` fits any cell size to it, so a re-export needs no change here. A
 * cow at 0.6 is about 56 px wide: the largest at which three stand side by side in their pen.
 */
const animalScales = {
	chicken: 0.3,
	cow: 0.6,
} as const satisfies Record<AnimalKind, number>;

/**
 * Each kind's stride: the px it walks while its walk sheet plays once (#1321's proposal for the admin
 * to tune). By the sheet's loop, so the feet keep to the ground when `sheetLoopTime` is tuned. At
 * its 1.5 s a chicken walks 8 px a second and a cow 8.7.
 */
const strides = {
	chicken: 12,
	cow: 13,
} as const satisfies Record<AnimalKind, number>;

/** The export's cell side, in px (#1238, "The export"). */
const exportCell = 128;

/**
 * Each pen's patches, one per animal in slot order, and the bubble's place. A patch is where one
 * animal's feet may walk, as `col,row` corners, and its route starts in its middle. The admin placed
 * them with the full herds on screen (#1241, 25 Dec 2026), clear of the feed that the trough's
 * upgrades add. Two pairs may cover each other a little, and the nearer one draws in front: chickens
 * 2 and 5 by about a fifth of their height, and cows 2 and 3 by about a third.
 * Each patch is clear of its pen's props. The herd draws at its pen lot's depth, over the props of
 * lower depth and under the rest, so a chicken draws over the haystack, the empty sack and the
 * rock even from behind them.
 * The chickens' feet keep a `col + row` of 10.875 to 12.3125, and the cows' one of 6 to 7.25, but for
 * cow 2, which walks at the back from 5.55.
 * The bubble's lift is 0.7 of the trough part's drawn height (`proto.js`, `.cue` over
 * `feed_trough_1`): 482 px at 1/6, × 0.99 in the chicken pen and × 0.9 in the cow pen.
 */
const penStages = {
	chickenPen: {
		kind: "chicken",
		patches: [
			// In front, by the trough.
			readTiles("5.205625,6.39125 5.365625,6.23125 5.515625,6.38125 5.355625,6.54125"),
			// Back, in front of the grain bin.
			readTiles("5.79125,5.42125 5.95625,5.25625 6.04625,5.34625 5.88125,5.51125"),
			// In front, in the middle.
			readTiles("5.7375,6.03125 5.8875,5.88125 5.9875,5.98125 5.8375,6.13125"),
			// Back left, by the feed sacks.
			readTiles("5.29375,5.575 5.41875,5.45 5.50875,5.54 5.38375,5.665"),
			// In front, by the haystack.
			readTiles("6.18125,5.68125 6.33125,5.53125 6.48125,5.68125 6.33125,5.83125"),
		],
		trough: { col: 5.15625, row: 6.46875, lift: 0.7 * (482 / 6) * 0.99 },
	},
	cowPen: {
		kind: "cow",
		patches: [
			// Left, in front of the trough.
			readTiles("7.305625,-0.816875 7.435625,-0.946875 7.575625,-0.806875 7.355625,-0.806875"),
			// Back, by the haystack.
			readTiles("7.465,-1.94 7.585,-2.06 7.785,-1.86 7.665,-1.74"),
			// Right, behind the stone wall.
			readTiles("8.20625,-1.384375 8.30625,-1.484375 8.50625,-1.284375 8.40625,-1.184375"),
		],
		trough: { col: 7, row: -1, lift: 0.7 * (482 / 6) * 0.9 },
	},
} as const satisfies Record<"chickenPen" | "cowPen", PenLayout>;

/** A pen's stage as the table lists it: grid points, and the bubble's lift over the trough in px. */
interface PenLayout {
	readonly kind: AnimalKind;
	/** Each animal's convex patch: its corners, clockwise on screen, `findRoute`'s area. */
	readonly patches: readonly (readonly Tile[])[];
	readonly trough: Tile & { readonly lift: number };
}

/** A pen lot's stage; null for any other lot. */
export function findPenStage(lot: Lot): PenStage | null {
	if (lot.sprite !== "chickenPen" && lot.sprite !== "cowPen") return null;

	const { kind, patches, trough } = penStages[lot.sprite];
	const box = findFootprintBox(lot);
	const local = ({ col, row }: Tile): LotPoint => {
		const { x, y } = findPoint(col, row);
		return { x: x - box.x, y: y - box.y };
	};
	const { x, y } = local(trough);
	return {
		animals: patches.map((patch, slot) => {
			const area = patch.map(local);
			return {
				kind,
				size: exportCell * animalScales[kind],
				// 0.37 of the loop, about 2 of its 6 cells, keeps neighbours out of step with no randomness.
				offset: (slot * 0.37) % 1,
				route: findRoute({
					seed: lot.index * 100 + slot,
					start: findMiddle(area),
					area,
					stride: strides[kind],
					loopTime: sheetLoopTime,
				}),
			};
		}),
		trough: { x, y: y - trough.lift },
	};
}

/** The mean of `corners`: inside any convex area. */
function findMiddle(corners: readonly LotPoint[]): LotPoint {
	const mean = (axis: "x" | "y") =>
		corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length;
	return { x: mean("x"), y: mean("y") };
}
