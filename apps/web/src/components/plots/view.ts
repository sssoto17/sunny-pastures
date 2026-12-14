import type { FarmState } from "@sunny-pastures/sim";

import { capitalise, nameGood } from "@/components/words";

// The plots' derived values (#1091): what a harvest added, pure, so the tests read them without a
// layout or a clock; and where on the screen the field and its plots are, read from the drawn
// tiles.

/** What a harvest put in the silo: its crop, how many and the words that rise ("+2 wheat"). */
export interface Harvested {
	readonly crop: string;
	readonly count: number;
	readonly words: string;
}

/** What harvesting plot `index` of `before` added, read from the farm it left, `after`. */
export function findHarvested(before: FarmState, after: FarmState, index: number): Harvested {
	const plot = before.plots[index];
	const crop = plot === undefined || plot.status === "empty" ? "" : plot.crop;
	const count = (after.silo[crop] ?? 0) - (before.silo[crop] ?? 0);
	return { crop, count, words: `+${String(count)} ${nameGood(crop, count)}` };
}

/** "Silo full! The wheat stays on plot 1.", for the live region. */
export function phraseSiloFull(farm: FarmState, index: number, label: string): string {
	const plot = farm.plots[index];
	const crop = plot === undefined || plot.status === "empty" ? "crop" : nameGood(plot.crop, 2);
	return `Silo full! The ${crop} stays on ${label.toLowerCase()}.`;
}

/** "Wheat", the growing crop's name as the popover shows it. */
export function nameCrop(crop: string): string {
	return capitalise(nameGood(crop, 2));
}

/** A point on the screen, in CSS px from the viewport's top left. */
export interface ScreenPoint {
	readonly x: number;
	readonly y: number;
}

/** The middle of plot `index`'s tile on the screen, where its crop takes off; null if not drawn. */
export function findPlotMiddle(index: number): ScreenPoint | null {
	const tile = document.querySelector(`[data-lot-tile="plot"][data-lot-index="${String(index)}"]`);
	if (tile === null) return null;

	const box = tile.getBoundingClientRect();
	return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * The middle of the field's top edge on the screen, where "Silo full!" rises (#1091): above the
 * field, on the ground, not beside one plot, since red on ripe wheat doesn't read. Null before the
 * map is drawn.
 */
export function findFieldTop(): ScreenPoint | null {
	const boxes = [...document.querySelectorAll('[data-lot-tile="plot"]')].map((tile) =>
		tile.getBoundingClientRect(),
	);
	if (boxes.length === 0) return null;

	const left = Math.min(...boxes.map((box) => box.left));
	const right = Math.max(...boxes.map((box) => box.right));
	return { x: (left + right) / 2, y: Math.min(...boxes.map((box) => box.top)) };
}
