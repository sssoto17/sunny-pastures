import {
	currentContent,
	levelOf,
	type FarmState,
	type LevelRow,
	type Refusal,
} from "@sunny-pastures/sim";

import type { SpriteId } from "@/client/sprites";
import type { FarmStore } from "@/client/store";
import { nameGood, nameLot, nameLotForSale } from "@/components/words";

import { findPlotSprite } from "./crops";
import { createBuyCheck, findOffer } from "./sale";
import type { Rect } from "./world";

// The lots (GLOSSARY.md, "Lot"): the fixed places on the farm map, in isometric coordinates. A lot
// is a place, so the table is data and what stands on it comes from the farm's state.

/** A lot's grid position: `col` runs down-right and `row` down-left, in whole tiles. */
export interface LotPlace {
	readonly col: number;
	readonly row: number;
}

/** A lot's place and size: it covers `col..col+footprint-1` × `row..row+footprint-1` (#950). */
export interface LotFootprint extends LotPlace {
	/** Tiles per side; the lot is square. */
	readonly footprint: 1 | 2;
}

/** A barn and an order stall are extra ways into the storage dialog and the order board (#950). */
export type LotKind = "plot" | "facility" | "pen" | "barn" | "orderStall";

export interface Lot extends LotFootprint {
	readonly kind: LotKind;
	/** The index in content order: the plot's, the facility's or the pen's own (D12); else 0. */
	readonly index: number;
	/** The facility's or pen's name; a plot's is numbered from its index. */
	readonly label: string;
	/** The sprite shown once the lot is bought. */
	readonly sprite: SpriteId;
}

/**
 * Laid out by the admin with the real art on screen (#1040): the six starting plots scattered in the
 * middle, the barn and the bakery behind them, the feed mill and the order stall to the left, and
 * the pens and the dairy to the right and in front (the current content, `currentContent`). The
 * barn's art clears the order stall and the feed mill clears every plot. Footprints per #950,
 * decision 10; none overlap (lots.test.ts).
 */
export const lots = [
	{
		kind: "plot",
		index: 0,
		label: nameLot("plot", 0),
		sprite: "plotEmpty",
		col: 3,
		row: 1,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 1,
		label: nameLot("plot", 1),
		sprite: "plotEmpty",
		col: 4,
		row: 1,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 2,
		label: nameLot("plot", 2),
		sprite: "plotEmpty",
		col: 6,
		row: 1,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 3,
		label: nameLot("plot", 3),
		sprite: "plotEmpty",
		col: 2,
		row: 2,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 4,
		label: nameLot("plot", 4),
		sprite: "plotEmpty",
		col: 4,
		row: 3,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 5,
		label: nameLot("plot", 5),
		sprite: "plotEmpty",
		col: 5,
		row: 3,
		footprint: 1,
	},
	{
		kind: "pen",
		index: 0,
		label: nameLot("pen", 0),
		sprite: "chickenPen",
		col: 5,
		row: 5,
		footprint: 2,
	},
	{
		kind: "facility",
		index: 0,
		label: nameLot("facility", 0),
		sprite: "feedMill",
		col: -1,
		row: 4,
		footprint: 1,
	},
	{
		kind: "facility",
		index: 1,
		label: nameLot("facility", 1),
		sprite: "bakery",
		col: 3,
		row: -1,
		footprint: 2,
	},
	{
		kind: "pen",
		index: 1,
		label: nameLot("pen", 1),
		sprite: "cowPen",
		col: 7,
		row: -2,
		footprint: 2,
	},
	{
		kind: "facility",
		index: 2,
		label: nameLot("facility", 2),
		sprite: "dairy",
		col: 9,
		row: 3,
		footprint: 2,
	},
	{ kind: "barn", index: 0, label: "Barn", sprite: "barnBuilding", col: 0, row: 1, footprint: 2 },
	{
		kind: "orderStall",
		index: 0,
		label: "Order stall",
		sprite: "orderStall",
		col: 1,
		row: 6,
		footprint: 1,
	},
] as const satisfies readonly Lot[];

/**
 * A tile's drawn size, in px: the art's 256 × 148 grass tile at `defaultArtScale`, 1/2, so the
 * diamond is 1.73 times as wide as it is tall (#950, #1274; ADR-0010, "Map").
 */
export const tileSize = { width: 128, height: 74 } as const;

/** The top left of the box around the lot's tile diamond, in px from the content's origin. */
export function lotPosition(lot: LotPlace): { x: number; y: number } {
	return {
		x: ((lot.col - lot.row) * tileSize.width) / 2,
		y: ((lot.col + lot.row) * tileSize.height) / 2,
	};
}

/**
 * The box around the lot's footprint diamond, `128f × 74f` px for footprint `f`: its hit area, and
 * the box its sprite stands on, bottom centre on the footprint's bottom corner (#950, decision 5).
 */
export function findFootprintBox(lot: LotFootprint): Rect {
	return {
		x: lotPosition({ col: lot.col, row: lot.row + lot.footprint - 1 }).x,
		y: lotPosition(lot).y,
		width: tileSize.width * lot.footprint,
		height: tileSize.height * lot.footprint,
	};
}

/**
 * The depth of the footprint's front tile, `(col+f-1) + (row+f-1)`: nearer lots have a larger sum,
 * so they stack over the ones behind them (#950, decision 5).
 */
export function lotDepth(lot: LotFootprint): number {
	return lot.col + lot.row + 2 * (lot.footprint - 1);
}

/**
 * The footprint's diamond, 1 px inside its `width` × `height` box for the stroke, as an SVG path
 * with its corners rounded (#1240's Resolution): each corner is cut a fifth of the way along both
 * of its edges, and the cuts are joined by a curve through the corner, at every zoom since it
 * scales with the map.
 */
export function findOutlinePath(width: number, height: number): string {
	const corners = [
		[width / 2, 1],
		[width - 1, height / 2],
		[width / 2, height - 1],
		[1, height / 2],
	] as const;
	const parts = corners.map((corner, i) => {
		const before = cutToward(corner, corners[(i + 3) % 4] ?? corner);
		const after = cutToward(corner, corners[(i + 1) % 4] ?? corner);
		return `${i === 0 ? "M" : "L"}${before} Q${corner.join(" ")} ${after}`;
	});
	return `${parts.join(" ")} Z`;
}

/** The point a fifth of the way from `corner` to `toward`, as "x y", to a hundredth of a px. */
function cutToward(corner: readonly [number, number], toward: readonly [number, number]): string {
	const cut = 0.2;
	return [0, 1]
		.map((axis) => {
			const from = corner[axis] ?? 0;
			return String(Number((from + ((toward[axis] ?? 0) - from) * cut).toFixed(2)));
		})
		.join(" ");
}

/** The lots every farm starts with: the six plots, the barn and the order stall (#1039). */
const startingKinds: ReadonlySet<LotKind> = new Set(["plot", "barn", "orderStall"]);

/** How far a building's art may stand above its footprint's box, in px: half a tile's width. */
const artHeadroom = tileSize.width / 2;

/** The box around every footprint in `boxes`. */
export function findBounds(boxes: readonly Rect[]): Rect {
	const left = Math.min(...boxes.map((b) => b.x));
	const top = Math.min(...boxes.map((b) => b.y));
	return {
		x: left,
		y: top,
		width: Math.max(...boxes.map((b) => b.x + b.width)) - left,
		height: Math.max(...boxes.map((b) => b.y + b.height)) - top,
	};
}

/**
 * The box the first view frames (#1039). Its size sets the zoom: the starting lots' footprints,
 * with `artHeadroom` above and below them, since a building's art stands taller than its footprint
 * (the barn's roof) and its exact height is only known once the art loads (#1080). Its centre is
 * the middle of every lot on the map, the starting lots and those for sale, so the view looks
 * balanced (#1084).
 */
export function findStartingFrame(): Rect {
	const starting = findBounds(
		lots.filter((lot) => startingKinds.has(lot.kind)).map(findFootprintBox),
	);
	const all = findBounds(lots.map(findFootprintBox));
	const { width } = starting;
	const height = starting.height + 2 * artHeadroom;
	return {
		x: all.x + (all.width - width) / 2,
		y: all.y + (all.height - height) / 2,
		width,
		height,
	};
}

export interface LotLook {
	readonly name: string;
	/** What stands on the lot; null while it is for sale, which shows only its outline (#950). */
	readonly sprite: SpriteId | null;
	/** True while nothing is bought on the lot yet. */
	readonly isForSale: boolean;
	/**
	 * The lot's price in coins while it is for sale and its Level is reached, so it shows its ghost
	 * and its "Buy" tag (#1240's Resolution); else null.
	 */
	readonly price: number | null;
	/** The Level that opens the lot while it is for sale and that Level isn't reached; else null. */
	readonly opensAt: number | null;
	/**
	 * True on a plot whose crop is ready: its crop hops, and its name says a press harvests it. It
	 * carries no label (#1178). A building's or pen's finished goods show in a token (#1054).
	 */
	readonly isRipe: boolean;
}

/**
 * What a lot shows and is called, from the farm at `now` (ms, the store's clock): the accessible
 * name, the sprite and whether a plot is ripe. A ripe plot's cue is its picture and its hop (ADR-0010,
 * "attention cues"); finished jobs and waiting products are the goods token's (#1054, `goods.ts`).
 */
function describeLot(lot: Lot, farm: FarmState, now: number, findSale: FindSale): LotLook {
	if (lot.kind === "plot") return describePlot(lot, farm, now, findSale);

	// Always there: the farm's state holds no barn or stall to buy (#950, decision 9). A bought
	// building's finished goods wait in a token over it, not in its name (#1054).
	const isBuilt = lot.kind === "barn" || lot.kind === "orderStall" || isOwned(lot, farm);
	return isBuilt ? standing(lot.label, lot.sprite) : findSale(farm);
}

/** A lot with its building on it. */
function standing(name: string, sprite: SpriteId | null): LotLook {
	return { name, sprite, isForSale: false, price: null, opensAt: null, isRipe: false };
}

/** Whether the pen or facility on `lot` is bought in `farm`: its owned list's entry is set. */
export function isOwned(lot: Lot, farm: FarmState): boolean {
	// An unbought pen or facility is `null` in the farm, one entry per content item (ADR-0003).
	return ((lot.kind === "pen" ? farm.pens : farm.facilities)[lot.index] ?? null) !== null;
}

/**
 * The selector for `lot`'s look, read through `useFarmShallow`: a lot re-renders only when what it
 * shows changes, never for a tick that changes nothing it shows (#1002, decision 3). Before the
 * farm loads, a lot shows its label alone. Keep the selector while the lot stays the same: it holds
 * the sim's last answer about the lot's buy. While `heldLevel` is set, a lot for sale that a later Level
 * opens still looks locked (#1486).
 */
export function selectLotLook(
	lot: Lot,
	heldLevel: number | null = null,
): (store: FarmStore) => LotLook {
	const offer = findOffer(lot);
	const findRefusal = offer === null ? null : createBuyCheck(offer.action);
	const findSale: FindSale = (farm) =>
		forSale(lot, offer?.price ?? null, findRefusal?.(holdAtLevel(farm, heldLevel)) ?? null);
	return ({ predicted, now }) =>
		predicted === null ? standing(lot.label, null) : describeLot(lot, predicted, now, findSale);
}

/** `farm` with no more XP than Level `level` has room for, so the sim still locks what is newer. */
function holdAtLevel(farm: FarmState, level: number | null): FarmState {
	const { levels }: { levels: readonly LevelRow[] } = currentContent;
	const next = level === null ? undefined : levels[level]?.xp;
	return next === undefined || farm.xp < next ? farm : { ...farm, xp: next - 1 };
}

/** What a lot shows on a farm that hasn't bought it. */
type FindSale = (farm: FarmState) => LotLook;

/**
 * A lot for sale (#1240's Resolution), locked when that is why the sim refuses its buy (#1346): a
 * locked one is named with the Level that opens it, and has no price; any other with its price,
 * which its tag shows, whether or not the farm has the coins.
 */
function forSale(lot: Lot, offered: number | null, refusal: Refusal | null): LotLook {
	const isLocked = refusal?.kind === "locked";
	const price = isLocked ? null : offered;
	const opensAt = isLocked ? refusal.level : null;
	const name = nameLotForSale(lot.label, price, opensAt);
	return { name, sprite: null, isForSale: true, price, opensAt, isRipe: false };
}

function describePlot(lot: Lot, farm: FarmState, now: number, findSale: FindSale): LotLook {
	const plot = farm.plots[lot.index];
	if (plot === undefined) return findSale(farm);

	const sprite = findPlotSprite(plot, now, currentContent, levelOf(farm.xp, currentContent));
	const look = { sprite, isForSale: false, price: null, opensAt: null };
	if (plot.status === "empty") return { ...look, name: `${lot.label}: empty`, isRipe: false };

	const crop = nameGood(plot.crop, 2);
	// A ripe plot's tap harvests it, so its name says what a press does (#1091).
	if (plot.status === "ready") {
		return { ...look, name: `Harvest the ${crop} on ${lot.label.toLowerCase()}`, isRipe: true };
	}
	return { ...look, name: `${lot.label}: ${crop}, ${plot.status}`, isRipe: false };
}
