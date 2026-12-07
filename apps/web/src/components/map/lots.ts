import { currentContent, type FarmState } from "@sunny-pastures/sim";

import type { SpriteId } from "@/client/sprites";

import { nameGood } from "../orderBoard";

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

export type LotKind = "plot" | "facility" | "pen";

export interface Lot extends LotFootprint {
	readonly kind: LotKind;
	/** The index in content order: the plot's, the facility's or the pen's own (D12). */
	readonly index: number;
	/** The facility's or pen's name; a plot's is numbered from its index. */
	readonly label: string;
	/** The sprite shown once the lot is bought. */
	readonly sprite: SpriteId;
}

/**
 * The 6 starting plots together in two rows of three; the two pens in a row beside them; the feed
 * mill, the bakery and the dairy in a row in front of the pens (the current content,
 * `currentContent`). Footprints per #950, decision 10; none overlap (lots.test.ts).
 */
export const lots = [
	{ kind: "plot", index: 0, label: "Plot 1", sprite: "plotEmpty", col: 0, row: 0, footprint: 1 },
	{ kind: "plot", index: 1, label: "Plot 2", sprite: "plotEmpty", col: 1, row: 0, footprint: 1 },
	{ kind: "plot", index: 2, label: "Plot 3", sprite: "plotEmpty", col: 2, row: 0, footprint: 1 },
	{ kind: "plot", index: 3, label: "Plot 4", sprite: "plotEmpty", col: 0, row: 1, footprint: 1 },
	{ kind: "plot", index: 4, label: "Plot 5", sprite: "plotEmpty", col: 1, row: 1, footprint: 1 },
	{ kind: "plot", index: 5, label: "Plot 6", sprite: "plotEmpty", col: 2, row: 1, footprint: 1 },
	{
		kind: "pen",
		index: 0,
		label: "Chicken pen",
		sprite: "chickenPen",
		col: 4,
		row: 0,
		footprint: 2,
	},
	{
		kind: "facility",
		index: 0,
		label: "Feed mill",
		sprite: "feedMill",
		col: 4,
		row: 3,
		footprint: 1,
	},
	{ kind: "facility", index: 1, label: "Bakery", sprite: "bakery", col: 5, row: 3, footprint: 2 },
	{ kind: "pen", index: 1, label: "Cow pen", sprite: "cowPen", col: 7, row: 0, footprint: 2 },
	{ kind: "facility", index: 2, label: "Dairy", sprite: "dairy", col: 7, row: 3, footprint: 2 },
] as const satisfies readonly Lot[];

/**
 * The name of lot `index` of `kind`, in content order, as the map labels it ("Feed mill"). A lot
 * past the table's, such as a plot bought beyond the start, is numbered from its index.
 */
export function nameLot(kind: LotKind, index: number): string {
	const lot = lots.find((l) => l.kind === kind && l.index === index);
	return lot?.label ?? `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${String(index + 1)}`;
}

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
export function footprintBox(lot: LotFootprint): {
	x: number;
	y: number;
	width: number;
	height: number;
} {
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

/** The middle of the lots' footprints: the point the camera centres on. */
export function mapCenter(): { x: number; y: number } {
	const boxes = lots.map(footprintBox);
	return {
		x: (Math.min(...boxes.map((b) => b.x)) + Math.max(...boxes.map((b) => b.x + b.width))) / 2,
		y: (Math.min(...boxes.map((b) => b.y)) + Math.max(...boxes.map((b) => b.y + b.height))) / 2,
	};
}

export interface LotLook {
	readonly name: string;
	readonly sprite: SpriteId;
	/** True while the lot shows the "For sale" sign: nothing is bought on it yet. */
	readonly isForSale: boolean;
	/**
	 * What waits to be collected on the lot, as a short phrase ("ready", "2 eggs waiting"), or null
	 * when nothing does. It is in `name` and is the text of the lot's attention cue (#608).
	 */
	readonly cue: string | null;
}

/**
 * What a lot shows and is called, from the farm: the accessible name, the sprite and the attention
 * cue. A ready plot, a finished job and waiting eggs are the cues (ADR-0010, "attention cues").
 */
export function describeLot(lot: Lot, farm: FarmState): LotLook {
	if (lot.kind === "plot") return describePlot(lot, farm);

	// An unbought pen or facility is `null` in the farm, one entry per content item (ADR-0003).
	const entry = (lot.kind === "pen" ? farm.pens : farm.facilities)[lot.index] ?? null;
	if (entry === null) return forSale(lot);

	const cue = describeCue(lot, farm);
	const name = cue === null ? lot.label : `${lot.label}: ${cue}`;
	return { name, sprite: lot.sprite, isForSale: false, cue };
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

function forSale(lot: Lot): LotLook {
	return { name: `${lot.label}: for sale`, sprite: "lotForSale", isForSale: true, cue: null };
}

function describePlot(lot: Lot, farm: FarmState): LotLook {
	const plot = farm.plots[lot.index];
	if (plot === undefined) return forSale(lot);
	if (plot.status === "empty") {
		return { name: `${lot.label}: empty`, sprite: "plotEmpty", isForSale: false, cue: null };
	}

	const sprite = plot.status === "ready" ? "plotReady" : "plotGrowing";
	const cue = plot.status === "ready" ? "ready" : null;
	return { name: `${lot.label}: ${plot.crop}, ${plot.status}`, sprite, isForSale: false, cue };
}
