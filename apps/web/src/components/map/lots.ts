import { currentContent, type FarmState } from "@sunny-pastures/sim";

import type { SpriteId } from "@/client/sprites";
import type { FarmStore } from "@/client/store";
import { nameGood, nameLot } from "@/components/words";

import { findPlotSprite } from "./crops";
import { findOffer } from "./sale";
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
 * The 6 starting plots together in two rows of three; the two pens in a row beside them; the feed
 * mill, the bakery and the dairy in a row in front of the pens, and the barn and the order stall
 * in front of the plots (the current content,
 * `currentContent`). Footprints per #950, decision 10; none overlap (lots.test.ts).
 */
export const lots = [
	{
		kind: "plot",
		index: 0,
		label: nameLot("plot", 0),
		sprite: "plotEmpty",
		col: 0,
		row: 0,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 1,
		label: nameLot("plot", 1),
		sprite: "plotEmpty",
		col: 1,
		row: 0,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 2,
		label: nameLot("plot", 2),
		sprite: "plotEmpty",
		col: 2,
		row: 0,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 3,
		label: nameLot("plot", 3),
		sprite: "plotEmpty",
		col: 0,
		row: 1,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 4,
		label: nameLot("plot", 4),
		sprite: "plotEmpty",
		col: 1,
		row: 1,
		footprint: 1,
	},
	{
		kind: "plot",
		index: 5,
		label: nameLot("plot", 5),
		sprite: "plotEmpty",
		col: 2,
		row: 1,
		footprint: 1,
	},
	{
		kind: "pen",
		index: 0,
		label: nameLot("pen", 0),
		sprite: "chickenPen",
		col: 4,
		row: 0,
		footprint: 2,
	},
	{
		kind: "facility",
		index: 0,
		label: nameLot("facility", 0),
		sprite: "feedMill",
		col: 4,
		row: 3,
		footprint: 1,
	},
	{
		kind: "facility",
		index: 1,
		label: nameLot("facility", 1),
		sprite: "bakery",
		col: 5,
		row: 3,
		footprint: 2,
	},
	{
		kind: "pen",
		index: 1,
		label: nameLot("pen", 1),
		sprite: "cowPen",
		col: 7,
		row: 0,
		footprint: 2,
	},
	{
		kind: "facility",
		index: 2,
		label: nameLot("facility", 2),
		sprite: "dairy",
		col: 7,
		row: 3,
		footprint: 2,
	},
	{ kind: "barn", index: 0, label: "Barn", sprite: "barnBuilding", col: 0, row: 3, footprint: 2 },
	{
		kind: "orderStall",
		index: 0,
		label: "Order stall",
		sprite: "orderStall",
		col: 2,
		row: 3,
		footprint: 1,
	},
] as const satisfies readonly Lot[];

/**
 * A tile's drawn size, in px: the art pack's 768 × 444 grass tile at 1/6, so the diamond is 1.73
 * times as wide as it is tall (#950; ADR-0010, "Map").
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

/** The lots every farm starts with: the six plots, the barn and the order stall (#1039). */
const startingKinds: ReadonlySet<LotKind> = new Set(["plot", "barn", "orderStall"]);

/** How far a building's art may stand above its footprint's box, in px: half a tile's width. */
const artHeadroom = tileSize.width / 2;

/** The box around every footprint in `boxes`. */
function findBounds(boxes: readonly Rect[]): Rect {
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
	const width = starting.width;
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
	/** The lot's price in coins while it is for sale and can be bought; else null. */
	readonly price: number | null;
	/**
	 * What waits to be collected on the lot, as a short phrase ("ready", "2 eggs waiting"), or null
	 * when nothing does. It is in `name` and is the text of the lot's attention cue (#608).
	 */
	readonly cue: string | null;
}

/**
 * What a lot shows and is called, from the farm at `now` (ms, the store's clock): the accessible
 * name, the sprite and the attention cue. A ready plot, a finished job and waiting eggs are the
 * cues (ADR-0010, "attention cues").
 */
function describeLot(lot: Lot, farm: FarmState, now: number): LotLook {
	if (lot.kind === "plot") return describePlot(lot, farm, now);

	// Always there: the farm's state holds no barn or stall to buy (#950, decision 9).
	if (lot.kind === "barn" || lot.kind === "orderStall") {
		return { name: lot.label, sprite: lot.sprite, isForSale: false, price: null, cue: null };
	}

	// An unbought pen or facility is `null` in the farm, one entry per content item (ADR-0003).
	const entry = (lot.kind === "pen" ? farm.pens : farm.facilities)[lot.index] ?? null;
	if (entry === null) return forSale(lot);

	const cue = describeCue(lot, farm);
	const name = cue === null ? lot.label : `${lot.label}: ${cue}`;
	return { name, sprite: lot.sprite, isForSale: false, price: null, cue };
}

/**
 * The selector for `lot`'s look, read through `useFarmShallow`: a lot re-renders only when what it
 * shows changes, never for a tick that changes nothing it shows (#1002, decision 3). Before the
 * farm loads, a lot shows its label alone.
 */
export function selectLotLook(lot: Lot): (store: FarmStore) => LotLook {
	return ({ predicted, now }) =>
		predicted === null
			? { name: lot.label, sprite: null, isForSale: false, price: null, cue: null }
			: describeLot(lot, predicted, now);
}

function describeCue(lot: Lot, farm: FarmState): string | null {
	if (lot.kind === "pen") {
		const waiting = farm.pens[lot.index]?.products ?? 0;
		if (waiting === 0) return null;

		const product = currentContent.pens[lot.index]?.product ?? "";
		return `${String(waiting)} ${nameGood(product, waiting)} waiting`;
	}

	const done = (farm.facilities[lot.index]?.jobs ?? []).filter((job) => job.status === "done");
	return done.length === 0 ? null : `${String(done.length)} ready`;
}

/** A lot for sale is named with its price, which its badge shows beside a coin (#950, decision 8). */
function forSale(lot: Lot): LotLook {
	const price = findOffer(lot)?.price ?? null;
	const name = `${lot.label}: for sale${price === null ? "" : `, ${String(price)} coins`}`;
	return { name, sprite: null, isForSale: true, price, cue: null };
}

function describePlot(lot: Lot, farm: FarmState, now: number): LotLook {
	const plot = farm.plots[lot.index];
	if (plot === undefined) return forSale(lot);

	const sprite = findPlotSprite(plot, now, currentContent);
	const look = { sprite, isForSale: false, price: null };
	if (plot.status === "empty") return { ...look, name: `${lot.label}: empty`, cue: null };

	const cue = plot.status === "ready" ? "ready" : null;
	return { ...look, name: `${lot.label}: ${nameGood(plot.crop, 2)}, ${plot.status}`, cue };
}
