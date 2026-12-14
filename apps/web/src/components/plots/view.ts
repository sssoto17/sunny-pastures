import type { FarmState } from "@sunny-pastures/sim";

import { capitalise, nameGood } from "@/components/words";

// The plots' derived values (#1091): what a harvest added, pure, so the tests read them without a
// layout or a clock.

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

/** "Wheat", the growing crop's name as the popover shows it. */
export function nameCrop(crop: string): string {
	return capitalise(nameGood(crop, 2));
}
