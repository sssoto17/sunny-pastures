import {
	currentContent,
	growMsOf,
	levelOf,
	type Crop,
	type FarmState,
	type Refusal,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { capitalise, formatTimeLeft, nameGood, phraseRefusal } from "@/components/words";

// The plots' derived values (#1091): what a crop bubble says and what a harvest added, pure, so the
// tests read them without a layout or a clock; and where on the screen the field and its plots
// are, read from the drawn tiles. Whether a
// crop can be planted is the sim's dry run of the very `plant` action a tap sends (MUST-12).

/** A crop bubble in an empty plot's strip, as plain values. */
export interface CropBubble {
	readonly crop: string;
	/** Its accessible name: "Plant wheat, 2 coins, 2 min". */
	readonly label: string;
	readonly price: number;
	/** The grow time in the game's words ("2 min"). */
	readonly time: string;
	/** `open` plants; `locked` waits for a Level; `short` can't be afforded now. */
	readonly state: "open" | "locked" | "short";
	/** Why it can't be planted: "Reach Level N to unlock", or a short one's reason line. */
	readonly reason: string | null;
}

const crops: readonly (readonly [string, Crop])[] = Object.entries(currentContent.crops);

/** Every crop, in content order, as a bubble for planting plot `index` on `farm`. */
export function listCropBubbles(farm: FarmState, index: number): readonly CropBubble[] {
	const level = levelOf(farm.xp, currentContent);
	return crops.map(([crop, rules]) => {
		const time = formatTimeLeft(growMsOf(rules, level));
		const price = rules.seedPrice;
		const coins = `${String(price)} ${price === 1 ? "coin" : "coins"}`;
		const tried = checkAction(farm, { type: "plant", plot: index, crop });
		const refusal = tried.ok ? null : tried.refusal;
		const state = findBubbleState(refusal);
		const label = `Plant ${nameGood(crop, 2)}, ${coins}, ${time}${state === "locked" ? ", locked" : ""}`;
		return { crop, label, price, time, state, reason: phraseBubble(refusal) };
	});
}

function findBubbleState(refusal: Refusal | null): CropBubble["state"] {
	if (refusal === null) return "open";

	return refusal.kind === "locked" ? "locked" : "short";
}

/** A locked crop's tooltip, in the decision's words; any other refusal in `words/`'s (#1052). */
function phraseBubble(refusal: Refusal | null): string | null {
	if (refusal === null) return null;

	if (refusal.kind === "locked" && refusal.level !== null) {
		return `Reach Level ${String(refusal.level)} to unlock`;
	}
	return phraseRefusal(refusal);
}

/** What a harvest put in the silo: one good id per piece, and the live region's words. */
export interface Harvested {
	/** The crop, once per piece, as `RisingGoods` and the flight to Storage take it (#1140). */
	readonly goods: readonly string[];
	/** "Harvested 2 wheat.": the rise shows no crop name, so the live region says it. */
	readonly announcement: string;
}

/** What harvesting plot `index` of `before` added, read from the farm it left, `after`. */
export function findHarvested(before: FarmState, after: FarmState, index: number): Harvested {
	const plot = before.plots[index];
	const crop = plot === undefined || plot.status === "empty" ? "" : plot.crop;
	const count = (after.silo[crop] ?? 0) - (before.silo[crop] ?? 0);
	return {
		goods: Array<string>(count).fill(crop),
		announcement: `Harvested ${String(count)} ${nameGood(crop, count)}.`,
	};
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

/** The plot under a point on the screen: the index on the plot tile it hits, or null. */
export function readPlotIndex(element: Element | null): number | null {
	const tile = element?.closest<HTMLElement>('[data-lot-tile="plot"]') ?? null;
	const index = Number(tile?.dataset["lotIndex"]);
	return tile === null || !Number.isInteger(index) ? null : index;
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
