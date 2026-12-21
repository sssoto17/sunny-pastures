import type { FarmStore } from "@/client/store";

import { findStandingPlace } from "./decorations";
import { lots } from "./lots";

// The pens' animals (#1320; #1238's decisions): cosmetic and client-only, so the tables are data
// and only how many each pen holds comes from the farm. Pure, so the files, scales, count and
// depth are tested without a layout. The spots, caps and scales are the lane's proposal for the
// admin to tune (admin, 21 Dec 2026).

/** A pen that shows animals, by its lot's sprite id, which is also its content id. */
export type HerdPen = "chickenPen" | "cowPen";

type AnimalKind = "chicken" | "chick" | "rooster" | "cow";

interface AnimalArt {
	/** The art bucket's folder under `animals/`, one per pen. */
	readonly folder: string;
	/**
	 * The drawn side of one cell, as a factor on the 128 px cell of the 21 Dec export. The pack
	 * draws every animal on one canvas, so a cow's factor is far larger than a chicken's. The atom
	 * fits the sheet to that side whatever its cell size, so a re-export needs no change here.
	 */
	readonly scale: number;
}

const animalArt = {
	chicken: { folder: "chicken", scale: 0.3 },
	chick: { folder: "chicken", scale: 0.18 },
	rooster: { folder: "chicken", scale: 0.34 },
	cow: { folder: "cow", scale: 0.7 },
} as const satisfies Record<AnimalKind, AnimalArt>;

/** Where an animal stands on its pen's ground: a grid point, as a prop's, and which way it faces. */
interface Spot {
	readonly col: number;
	readonly row: number;
	/** Faces left: the sheets face right, so it is drawn mirrored. */
	readonly isFlipped?: true;
}

interface Herd {
	readonly main: AnimalKind;
	/** The main animal's spots, one per animal the pen holds: their number is the cap. */
	readonly spots: readonly Spot[];
	/** Animals shown beside the main ones whenever the pen is bought (#1238, at the split). */
	readonly extras: readonly (Spot & { readonly kind: AnimalKind })[];
}

/**
 * Each pen's herd: spots inside its footprint (`lots.ts`), clear of its parts in `decorations.ts`,
 * so a press on an animal lands on the pen's tile (#1320).
 */
const herds = {
	chickenPen: {
		main: "chicken",
		spots: [
			{ col: 5.6, row: 5.6 },
			{ col: 6.25, row: 5.5, isFlipped: true },
			{ col: 6.3, row: 6.1, isFlipped: true },
			{ col: 5.65, row: 6.05 },
			{ col: 6, row: 6.35 },
		],
		extras: [
			{ kind: "rooster", col: 6.4, row: 5.8, isFlipped: true },
			{ kind: "chick", col: 5.9, row: 5.85 },
			{ kind: "chick", col: 6.05, row: 6.05, isFlipped: true },
		],
	},
	cowPen: {
		main: "cow",
		spots: [
			{ col: 8, row: -1.6, isFlipped: true },
			{ col: 7.75, row: -0.95 },
			{ col: 8.3, row: -1 },
		],
		extras: [],
	},
} as const satisfies Record<HerdPen, Herd>;

/** One animal the map draws. */
export interface PenAnimal {
	/** Unique on the map: its pen and its place in the herd. */
	readonly key: string;
	/** Its idle and eat sheets, files in the art bucket. */
	readonly idle: string;
	readonly eat: string;
	/** Where its feet stand, in px, and its depth, as a prop's (`findStandingPlace`). */
	readonly x: number;
	readonly y: number;
	readonly depth: number;
	/** The drawn side of one cell, in px. */
	readonly side: number;
	readonly isFlipped: boolean;
	/** How far into its loop it starts, in ms, so a herd doesn't move in step. */
	readonly offset: number;
}

/** The art's cell side the scales are tuned for, in px (#1238, "The export"). */
const exportCell = 128;

/** One idle-and-eat loop's length, in ms: `SheetSprite`'s cycle. */
const cycle = 6000;

/**
 * The animals `pen` shows when it holds `held` (0 while unbought): as many of its main animal as
 * it holds, up to its cap, then its extras, in that order; none while it holds none.
 */
export function listPenAnimals(pen: HerdPen, held: number): readonly PenAnimal[] {
	if (held <= 0) return [];

	const herd: Herd = herds[pen];
	const main = herd.spots.slice(0, held).map((spot) => ({ ...spot, kind: herd.main }));
	return [...main, ...herd.extras].map((spot, index) => placeAnimal(pen, spot, index));
}

/** How many animals `pen` shows at most: its cap. */
export function readHerdCap(pen: HerdPen): number {
	return herds[pen].spots.length;
}

/**
 * The selector for how many animals each pen holds, read through `useFarmShallow`: the length of
 * its `animals` (the content's count plus its bought `animals` upgrades), 0 while it is unbought
 * or the farm hasn't loaded. Plain numbers, so a clock tick redraws no animal.
 */
export function selectHerdSizes({ predicted }: FarmStore): Record<HerdPen, number> {
	const held = (pen: HerdPen) => {
		const lot = lots.find((each) => each.sprite === pen);
		return lot === undefined ? 0 : (predicted?.pens[lot.index]?.animals.length ?? 0);
	};
	return { chickenPen: held("chickenPen"), cowPen: held("cowPen") };
}

/**
 * `first` and `second` merged by their feet, back to front, as the props are (`decorations.ts`,
 * #1205): two of the same rounded depth share a z-index, so the later one in the DOM, the nearer,
 * draws on top. A stable sort, so a tie keeps `first` behind.
 */
export function stackByFeet<A extends { readonly y: number }, B extends { readonly y: number }>(
	first: readonly A[],
	second: readonly B[],
): readonly (A | B)[] {
	return [...first, ...second].toSorted((a, b) => a.y - b.y);
}

function placeAnimal(pen: HerdPen, spot: Spot & { readonly kind: AnimalKind }, index: number) {
	const art: AnimalArt = animalArt[spot.kind];
	const base = `animals/${art.folder}/${spot.kind}`;
	return {
		key: `${pen}/${String(index)}`,
		idle: `${base}-idle-side.webp`,
		eat: `${base}-eat.webp`,
		...findStandingPlace(spot.col, spot.row),
		side: exportCell * art.scale,
		isFlipped: spot.isFlipped ?? false,
		// A step of 2.3 s keeps neighbours apart in the 6 s loop, with no randomness.
		offset: (index * 2300) % cycle,
	} satisfies PenAnimal;
}
