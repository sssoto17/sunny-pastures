import {
	currentContent,
	troughCapacityOf,
	type Action,
	type Animal,
	type FarmState,
	type OwnedPen,
	type Recipe,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { findPenAnimal, type SpriteId } from "@/client/sprites";
import {
	phraseAnimal,
	phraseChainLabel,
	phraseMillCall,
	phrasePenLine,
	type ChainWords,
	type MillCall,
} from "@/components/words";

// The pen's derived values (#1263, decided in #1056): what the map's animals, the feed bubble, the
// badge, the hover and the panel show, pure, so the tests read them without a layout. Whether the
// pen can be fed and whether the feed can be made are the sim's dry runs of the very actions a
// press sends (MUST-12); the counts are the farm's, and the times come from content and the sim.

/** What the feed bubble over the trough and the hungry animals' thoughts show (#1056). */
export type FeedCue =
	/** An animal is hungry and the barn holds feed: a tap or a drag feeds. */
	| { readonly state: "feed"; readonly inBarn: number }
	/** An animal is hungry and the barn holds none: a tap opens the pen's panel (#1371). */
	| { readonly state: "short" }
	/** Every animal has eaten and a larger trough has room: a tap or a drag fills it (#1527). */
	| { readonly state: "fill"; readonly inBarn: number }
	/** No animal is hungry and there is nothing to fill, or the sim refuses the feed for another reason: no bubble. */
	| { readonly state: "none" };

/** Pen `index`'s feed cue in `farm`. */
export function findFeedCue(farm: FarmState, index: number): FeedCue {
	const pen = farm.pens[index] ?? null;
	const rule = currentContent.pens[index];
	if (pen === null || rule === undefined) return noCue;

	const hasHungry = pen.animals.some(isHungry);
	if (!hasHungry && findStoredFeed(pen, index) === null) return noCue;

	const tried = checkAction(farm, { type: "feed", pen: index });
	if (tried.ok) return { state: hasHungry ? "feed" : "fill", inBarn: farm.barn[rule.feed] ?? 0 };

	return hasHungry && tried.refusal.kind === "goods" ? { state: "short" } : noCue;
}

/** What a larger trough holds for the animals' next meals (#1527). */
export interface StoredFeed {
	readonly portions: number;
	readonly capacity: number;
}

/**
 * Pen `index`'s stored feed, once its trough is upgraded; null before. The first trough is fed one
 * meal at a time, so a new farm's animals never feed themselves (MUST-06.8), and storing feed is
 * what the first upgrade buys.
 */
export function findStoredFeed(pen: OwnedPen, index: number): StoredFeed | null {
	const rule = currentContent.pens[index];
	if (rule === undefined) return null;

	const capacity = troughCapacityOf(pen, rule);
	return capacity > rule.troughCapacity ? { portions: pen.trough, capacity } : null;
}

/** Whether a drag over pen `index` has something to feed: a hungry animal, or a trough to fill. */
export function canTakeFeed(farm: FarmState, index: number): boolean {
	const hasHungry = farm.pens[index]?.animals.some(isHungry) ?? false;
	return hasHungry || findFeedCue(farm, index).state === "fill";
}

/** One animal standing in its pen on the map. */
export interface AnimalLook {
	/** Its slot in the pen (MUST-10.6). */
	readonly slot: number;
	/** Hungry: with its thought; a tap feeds it, or opens the panel when short. */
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

/** Pen `index`'s animal's sprite: the pen's picture, and its herd's without the art (#1263). */
export function findAnimalSprite(index: number): SpriteId {
	return findPenAnimal(currentContent.pens[index]?.id ?? "") ?? "chicken";
}

/**
 * The art's sheets of an animal of `kind` (#1238, "The export"), in its own folder under
 * `animals/`.
 */
export function findAnimalSheets(kind: string): Record<"idle" | "eat" | "walk", string> {
	const base = `animals/${kind}/${kind}`;
	return {
		idle: `${base}-idle-side.webp`,
		eat: `${base}-eat.webp`,
		walk: `${base}-walk-side.webp`,
	};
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

/** One stop of "Where chicken feed comes from" (#1056). */
export interface ChainStop {
	readonly stop: ChainWords["stop"];
	/** The picture in its bubble, by sprite id: the crop, the facility or the feed. */
	readonly picture: string;
	/** The count on it: the crop in the silo, the feed in the barn; null on the facility. */
	readonly count: number | null;
	/** Its tooltip label: "Wheat", "Make feed", "Feed!". */
	readonly label: string;
	/** The stop that holds things up, which takes the amber ring. */
	readonly isHeld: boolean;
}

/** Where pen `index`'s feed comes from, and the panel's one red while the barn holds none. */
export interface FeedChain {
	/** The facility that makes the feed, by index: its stop and the red go there. */
	readonly facility: number;
	readonly stops: readonly ChainStop[];
	/** "Make chicken feed", "Buy the feed mill", "2 ready in 46 s"; null while feed is in the barn. */
	readonly call: string | null;
}

/**
 * Pen `index`'s feed chain at `now`: its crop, the facility that makes its feed, and the feed, or
 * null when no facility makes it. The held stop (#1056): the feed while it waits in the barn for a
 * hungry animal; with none in the barn and none on its way, the facility to buy, else the crop
 * when the sim refuses the recipe for want of it, else the facility.
 */
export function findFeedChain(farm: FarmState, index: number, now: number): FeedChain | null {
	const pen = farm.pens[index] ?? null;
	const rule = currentContent.pens[index];
	const maker = rule === undefined ? null : findMaker(rule.feed);
	if (pen === null || rule === undefined || maker === null) return null;

	const supply = findSupply(farm, pen, rule.feed, maker, now);
	const held = findHeld(supply);
	const call = findCall(maker, rule.feed, supply);
	return {
		facility: maker.index,
		stops: findStops(maker, rule.feed, supply, held),
		call: call === null ? null : phraseMillCall(call),
	};
}

/** How many of the pen's animals are hungry: what the panel's hint counts. */
export function countHungry(pen: OwnedPen): number {
	return pen.animals.filter(isHungry).length;
}

/** The facility that makes pen `index`'s feed, by its index: where the panel's red and mill stop go. */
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

/** What the chain reads off the farm: the feed in the barn and how its maker stands. */
interface Supply {
	readonly inSilo: number;
	readonly inBarn: number;
	readonly hasHungry: boolean;
	readonly isUnbought: boolean;
	/** Whether the sim refuses the recipe for want of the crop. */
	readonly isCropShort: boolean;
	/** The feed made and waiting at the facility. */
	readonly done: number;
	/** The time left on the running job, if one runs. */
	readonly ms: number | null;
}

function findSupply(
	farm: FarmState,
	pen: OwnedPen,
	feed: string,
	maker: Maker,
	now: number,
): Supply {
	const facility = farm.facilities[maker.index] ?? null;
	const jobs = (facility?.jobs ?? []).filter((job) => job.recipe === maker.recipe);
	const running = jobs.find((job) => job.status === "running");
	const start: Action = { type: "startJob", facility: maker.index, recipe: maker.recipe };
	const tried = facility === null ? null : checkAction(farm, start);
	return {
		inSilo: farm.silo[maker.crop] ?? 0,
		inBarn: farm.barn[feed] ?? 0,
		hasHungry: pen.animals.some(isHungry),
		isUnbought: facility === null,
		isCropShort: tried !== null && !tried.ok && tried.refusal.kind === "goods",
		done: jobs.filter((job) => job.status === "done").length * maker.amount,
		ms: running?.status === "running" ? running.readyAt - now : null,
	};
}

function findStops(
	maker: Maker,
	feed: string,
	supply: Supply,
	held: ChainStop["stop"] | null,
): ChainStop[] {
	const { inSilo, inBarn, isUnbought, ms } = supply;
	const millState = isUnbought ? "buy" : (ms ?? (held === "mill" ? "make" : "idle"));
	const words: ChainWords[] = [
		{ stop: "crop", good: maker.crop, need: held === "crop" ? maker.need : null },
		{ stop: "mill", state: millState },
		{ stop: "feed", good: feed, isCalling: held === "feed" },
	];
	const counts = { crop: inSilo, mill: null, feed: inBarn };
	const pictures = { crop: maker.crop, mill: maker.id, feed };
	return words.map((each) => ({
		stop: each.stop,
		picture: pictures[each.stop],
		count: counts[each.stop],
		label: phraseChainLabel(each),
		isHeld: held === each.stop,
	}));
}

function findHeld(supply: Supply): ChainStop["stop"] | null {
	const { inBarn, hasHungry, done, ms, isUnbought, isCropShort } = supply;
	if (inBarn > 0) return hasHungry ? "feed" : null;

	if (ms !== null || done > 0) return null;

	if (isUnbought) return "mill";

	return isCropShort ? "crop" : "mill";
}

function findCall(maker: Maker, feed: string, supply: Supply): MillCall | null {
	const { inBarn, hasHungry, done, ms, isUnbought } = supply;
	if (!hasHungry || inBarn > 0) return null;

	if (isUnbought) return { kind: "buy", facility: maker.id, good: feed };

	if (done > 0) return { kind: "ready", amount: done, facility: maker.id };

	return ms === null
		? { kind: "make", facility: maker.id, good: feed }
		: { kind: "coming", amount: maker.amount, ms };
}
