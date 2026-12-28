import {
	currentContent,
	type AddOn,
	type Facility,
	type Pen,
	type PenUpgradeStep,
	type Recipe,
	type Store,
} from "@sunny-pastures/sim";

import { findCropUse, type Unlock } from "@/client/unlocks";

import {
	capitalise,
	joinWords,
	nameAddOn,
	nameAnimal,
	nameFacilityOrPen,
	nameGood,
	nameStore,
} from "../index";

// What the level-up's tooltips say of each unlock (#1486, decided in #1293): its name, and one line
// on what it makes or helps with. Every number and every good is the content's (MUST-12); only the
// sentences are written here.
// Pattern: one exhaustive switch over `Unlock`, so a new kind of unlock without words fails the type
// check. Rejected: a table of finished sentences, which a tuning of the content would make wrong.

/** An unlock in words: "Feed mill", "Turns wheat into feed for your chickens." */
export interface UnlockWords {
	readonly name: string;
	readonly line: string;
}

/** The words for `unlock`, which Level `level` brings. */
export function phraseUnlock(unlock: Unlock, level: number): UnlockWords {
	switch (unlock.kind) {
		case "crop":
			return { name: nameIt(unlock.id), line: phraseCrop(unlock.id, level) };
		case "facility":
			return { name: nameFacilityOrPen(unlock.id), line: phraseFacility(unlock.id) };
		case "pen":
			return { name: nameFacilityOrPen(unlock.id), line: phrasePen(unlock.id) };
		case "tier":
			return {
				name: `${nameFacilityOrPen(unlock.facility)} upgrade`,
				line: phraseTier(unlock.facility, unlock.tier),
			};
		case "addOn":
			return { name: nameAddOn(unlock.id), line: addOnLines[unlock.id] };
		case "penUpgrade":
			return phrasePenStep(unlock);
		case "storageUpgrade":
			return {
				name: `Bigger ${unlock.store}`,
				line: phraseCapacity(unlock.store, currentContent[unlock.store], unlock.step),
			};
		case "plots":
			return {
				name: countMore(unlock.count, "plot"),
				line: `Buy ${unlock.count === 1 ? "it" : "them"} to grow more crops at once.`,
			};
		case "orderSlots":
			return {
				name: countMore(unlock.count, "order"),
				line: `The order board holds ${unlock.count === 1 ? "one" : String(unlock.count)} more at a time.`,
			};
		case "orderGoods":
			return {
				name: "New in orders",
				line: `Orders can now ask for ${joinWords(unlock.goods.map((good) => nameGood(good, 2)))}.`,
			};
	}
}

/**
 * A recipe that a tier brings, shown for the tier (#1293: the strawberry cake, the cheese):
 * "Baked in the bakery once you buy its next upgrade." `isNext` is false when the same Level
 * unlocks a tier below it too, so it takes the last one.
 */
export function phraseRecipeUnlock(facility: string, good: string, isNext: boolean): UnlockWords {
	const place = nameFacilityOrPen(facility).toLowerCase();
	return {
		name: nameIt(good, 1),
		line: `${facility === "bakery" ? "Baked" : "Made"} in the ${place} once you buy its ${isNext ? "next" : "last"} upgrade.`,
	};
}

/** A crop by the first recipe that takes it: "A new crop. It becomes feed for cows." */
function phraseCrop(crop: string, level: number): string {
	const use = findCropUse(crop, level);
	if (use === null) return "A new crop.";

	const { good } = use.recipe.output;
	const eater = findEater(good);
	if (eater !== null) {
		const feed = `feed for ${nameAnimal(eater.id, 2)}`;
		return use.isLater ? `A new crop, and later ${feed}.` : `A new crop. It becomes ${feed}.`;
	}

	return use.isLater
		? `A new crop, and later the best part of a ${nameGood(good, 1)}.`
		: `A new crop. It goes into ${nameGood(good, 2)}.`;
}

/** What a facility makes as it is bought: "Turns milk into cream." */
function phraseFacility(id: string): string {
	const recipe = listRecipes(id, 1)[0];
	if (recipe === undefined) return "A new building.";

	const into = joinWords(recipe.inputs.map(({ good }) => nameGood(good, 2)));
	const { good } = recipe.output;
	const eater = findEater(good);
	const out = eater === null ? nameGood(good, 2) : `feed for your ${nameAnimal(eater.id, 2)}`;
	return id === "bakery" ? `Bakes ${out} from your ${into}.` : `Turns ${into} into ${out}.`;
}

/** What a pen gives: "Three chickens that lay eggs when you feed them.", "One cow that gives milk…" */
function phrasePen(id: string): string {
	const pen = findPen(id);
	if (pen === undefined) return "A new pen.";

	const count = numberWords[pen.animals] ?? String(pen.animals);
	const isOne = pen.animals === 1;
	const does = `${findPenVerbs(id).does}${isOne ? "s" : ""}`;
	return `${capitalise(count)} ${nameAnimal(id, pen.animals)} that ${does} ${nameGood(pen.product, 2)} when you feed ${isOne ? "it" : "them"}.`;
}

/** What buying a tier changes: "Bakes cookies, works faster and queues 3 jobs." */
function phraseTier(id: string, tier: number): string {
	const facility = facilities.find((each) => each.id === id);
	const row = facility?.tiers[tier - 2]; // tiers start at 2: tier 1 is the facility itself
	if (facility === undefined || row === undefined) return "Works faster.";

	const slotsBefore = facility.tiers[tier - 3]?.slots ?? facility.slots;
	const makes = id === "bakery" ? "bakes" : "makes";
	const added = listRecipes(id, tier).map(({ output }) => nameGood(output.good, 2));
	if (added.length === 0 && row.slots === slotsBefore) {
		const goods = Object.values(facility.recipes).map(({ output }) => nameGood(output.good, 2));
		return `${capitalise(makes)} ${joinWords(goods)} even faster.`;
	}

	const parts = [
		...(added.length > 0 ? [`${makes} ${joinWords(added)}`] : []),
		"works faster",
		...(row.slots > slotsBefore ? [`queues ${String(row.slots)} jobs`] : []),
	];
	return `${capitalise(joinWords(parts))}.`;
}

/** A pen's trough or animal step: "Bigger chicken trough", "One more chicken". */
function phrasePenStep({ pen: id, upgrade, step }: PenUpgradeStep): UnlockWords {
	const pen = findPen(id);
	const animal = nameAnimal(id, 1);
	const animals = nameAnimal(id, 2);
	const goods = pen === undefined ? "goods" : nameGood(pen.product, 2);
	if (upgrade === "animals") {
		const place = ordinalWords[(pen?.animals ?? 0) + step] ?? "new";
		return {
			name: `One more ${animal}`,
			line: `Room for a ${place} ${animal}, so more ${goods} each time.`,
		};
	}

	const portions = String(pen?.upgrades?.trough[step - 1]?.capacity ?? step + 1);
	return {
		name: `Bigger ${animal} trough`,
		line:
			step === 1
				? `Holds ${portions} portions, so your ${animals} keep ${findPenVerbs(id).doing} while you're away.`
				: `Holds ${portions} portions, so your ${animals} ${findPenVerbs(id).does} ${goods} for longer on their own.`,
	};
}

/** "Holds 75 goods instead of 50." */
function phraseCapacity(id: "barn" | "silo", store: Store, step: number): string {
	const before = step === 1 ? store.capacity : store.upgrades?.[step - 2]?.capacity;
	const after = store.upgrades?.[step - 1]?.capacity;
	if (before === undefined || after === undefined) return `${nameStore(id)} with more room.`;

	return `Holds ${String(after)} ${id === "barn" ? "goods" : "crops"} instead of ${String(before)}.`;
}

const { facilities, pens }: { facilities: readonly Facility[]; pens: readonly Pen[] } =
	currentContent;

function listRecipes(facility: string, tier: number): readonly Recipe[] {
	const recipes = facilities.find((each) => each.id === facility)?.recipes ?? {};
	return Object.values(recipes).filter((recipe) => recipe.tier === tier);
}

function findPen(id: string): Pen | undefined {
	return pens.find((pen) => pen.id === id);
}

/** The pen whose animals eat `good`; null for a good that is no feed. */
function findEater(good: string): Pen | null {
	return pens.find((pen) => pen.feed === good) ?? null;
}

function nameIt(good: string, count = 2): string {
	return capitalise(nameGood(good, count));
}

/** "One more order", "2 more plots". */
function countMore(count: number, noun: string): string {
	return count === 1 ? `One more ${noun}` : `${String(count)} more ${noun}s`;
}

/** What each pen's animals do, before their product's name and on its own, by pen id. */
const penVerbs = {
	chickenPen: { does: "lay", doing: "laying" },
	cowPen: { does: "give", doing: "giving milk" },
} as const satisfies Record<string, PenVerbs>;

interface PenVerbs {
	readonly does: string;
	readonly doing: string;
}

function findPenVerbs(pen: string): PenVerbs {
	const verbs: Readonly<Record<string, PenVerbs>> = penVerbs;
	return verbs[pen] ?? { does: "make", doing: "producing" };
}

const addOnLines = {
	loop: "An add-on that starts a building's recipe again by itself.",
	collector: "An add-on that moves a building's finished goods to storage for you.",
} as const satisfies Record<AddOn, string>;

/** Counts and places in words, by number: a pen holds a handful of animals. */
const numberWords = ["no", "one", "two", "three", "four", "five", "six"];
const ordinalWords = ["", "first", "second", "third", "fourth", "fifth", "sixth"];
