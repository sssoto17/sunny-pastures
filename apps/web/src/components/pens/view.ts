import {
	currentContent,
	type Animal,
	type FarmState,
	type OwnedPen,
	type Recipe,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import type { SpriteId } from "@/client/sprites";
import { phraseAnimal, phrasePenLine } from "@/components/words";

// The pen's derived values (#1263, decided in #1056): what the map's animals, the feed bubble, the
// badge, the hover and the panel show, pure, so the tests read them without a layout. Whether the
// pen can be fed and whether the feed can be made are the sim's dry runs of the very actions a
// press sends (MUST-12); the counts are the farm's, and the times come from content and the sim.

/** What the feed bubble over the trough and the hungry animals' thoughts show (#1056). */
export type FeedCue =
	/** An animal is hungry and the barn holds feed: a tap or a drag feeds. */
	| { readonly state: "feed"; readonly inBarn: number }
	/** An animal is hungry and the barn holds none: the feed mill shows, and a tap goes there. */
	| { readonly state: "short" }
	/** No animal is hungry, or the sim refuses the feed for another reason: no bubble. */
	| { readonly state: "none" };

/** Pen `index`'s feed cue in `farm`. */
export function findFeedCue(farm: FarmState, index: number): FeedCue {
	const pen = farm.pens[index] ?? null;
	const rule = currentContent.pens[index];
	if (pen === null || rule === undefined || !pen.animals.some(isHungry)) return noCue;

	const tried = checkAction(farm, { type: "feed", pen: index });
	if (tried.ok) return { state: "feed", inBarn: farm.barn[rule.feed] ?? 0 };

	return tried.refusal.kind === "goods" ? { state: "short" } : noCue;
}

/** One animal standing in its pen on the map. */
export interface AnimalLook {
	/** Its slot in the pen (MUST-10.6). */
	readonly slot: number;
	/** Hungry: pale, with its thought; a tap feeds it, or goes to the mill when short. */
	readonly isHungry: boolean;
	/** When a fed animal's product is ready; null while it is hungry. */
	readonly readyAt: number | null;
	/** A hungry animal's name, which says what a press does; a fed one's is `labelAnimal`'s. */
	readonly label: string | null;
}

/** Pen `index`'s animals, in slot order: no clock, so a tick changes none of them. */
export function listAnimals(pen: OwnedPen, index: number, cue: FeedCue): AnimalLook[] {
	const id = currentContent.pens[index]?.id ?? "";
	return pen.animals.map((animal, slot) => {
		if (animal.status === "producing") {
			return { slot, isHungry: false, readyAt: animal.readyAt, label: null };
		}

		const label = phraseAnimal(id, slot, cue.state === "short" ? "short" : "feed");
		return { slot, isHungry: true, readyAt: null, label };
	});
}

/** An animal's name for assistive tech at `now`: a fed one's says its time left. */
export function labelAnimal(look: AnimalLook, index: number, now: number): string {
	if (look.readyAt === null) return look.label ?? "";

	return phraseAnimal(currentContent.pens[index]?.id ?? "", look.slot, look.readyAt - now);
}

/**
 * A selector of pen `index`'s feed cue, memoised on the predicted farm, so a clock tick that leaves
 * the farm as it was gives the same cue and re-renders nothing.
 */
export function selectFeedCue(index: number): (farm: FarmState | null) => FeedCue {
	let last: FarmState | null = null;
	let cue: FeedCue = noCue;
	return (farm) => {
		if (farm !== last) cue = farm === null ? noCue : findFeedCue(farm, index);
		last = farm;
		return cue;
	};
}

/** What the pen makes now, for its badge and its hover card's head (#1056, as a facility's #1055). */
export interface PenHead {
	/** The product on its way, for the badge's picture; null when none is, and there is no badge. */
	readonly good: string | null;
	/** "Laying · next in 1 min 20 s", "Eggs ready to collect" or "No eggs on the way". */
	readonly line: string;
	/** How far the next product is, from 0 to 1, for the badge's ring. */
	readonly progress: number;
}

/** Pen `index`'s head at `now`: the soonest product, by its animal's stored time. */
export function findPenHead(pen: OwnedPen, index: number, now: number): PenHead {
	const rule = currentContent.pens[index];
	const times = pen.animals.flatMap((animal) =>
		animal.status === "producing" ? [animal.readyAt] : [],
	);
	const id = rule?.id ?? "";
	if (rule === undefined || times.length === 0) {
		return { good: null, line: phrasePenLine(id, null, pen.products), progress: 0 };
	}

	const next = Math.min(...times);
	const progress = Math.min(1, Math.max(0, 1 - (next - now) / (rule.seconds * 1000)));
	return { good: rule.product, line: phrasePenLine(id, next - now, pen.products), progress };
}

/** Pen `index`'s animal's picture; a cow is a placeholder until the art has one (#1263). */
export function findAnimalSprite(index: number): SpriteId {
	return currentContent.pens[index]?.id === "cowPen" ? "cow" : "chicken";
}

/** The slot a `feed` fed: idle before, producing after; null if none ate (the trough filled). */
export function findFedSlot(before: OwnedPen, after: OwnedPen): number | null {
	const slot = before.animals.findIndex(
		(animal, i) => isHungry(animal) && after.animals[i]?.status === "producing",
	);
	return slot === -1 ? null : slot;
}

/**
 * Where each slot stands, as a spot on the map, once the feed meant for the animal on `pressed`'s
 * spot went to slot `fed`. The sim feeds the first idle animal; the player fed the one they pressed,
 * so the two swap spots and the one pressed is the one that eats (#1263). The game remembers the
 * places only while it runs: a reload stands every animal on its own slot's spot again.
 */
export function placeFed(spots: readonly number[], pressed: number, fed: number): number[] {
	const next = [...spots];
	const from = next[pressed];
	const to = next[fed];
	if (from === undefined || to === undefined) return next;

	next[pressed] = to;
	next[fed] = from;
	return next;
}

/** The facility that makes pen `index`'s feed, by its index: where "go to the mill" goes. */
export function findFeedMaker(index: number): number | null {
	const rule = currentContent.pens[index];
	return rule === undefined ? null : (findMaker(rule.feed)?.index ?? null);
}

const noCue: FeedCue = { state: "none" };

function isHungry(animal: Animal): boolean {
	return animal.status === "idle";
}

/** The facility and recipe that make `good`, with the recipe's crop and its amounts. */
interface Maker {
	readonly index: number;
	readonly id: string;
	readonly recipe: string;
	readonly crop: string;
	readonly need: number;
	readonly amount: number;
}

function findMaker(good: string): Maker | null {
	for (const [index, facility] of currentContent.facilities.entries()) {
		for (const [recipe, rule] of Object.entries<Recipe>(facility.recipes)) {
			const input = rule.inputs[0];
			if (rule.output.good === good && input !== undefined) {
				const { good: crop, amount: need } = input;
				return { index, id: facility.id, recipe, crop, need, amount: rule.output.amount };
			}
		}
	}
	return null;
}
