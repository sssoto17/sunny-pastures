// Pens: buying them, feeding their troughs, the animals producing, and collecting the products
// (MUST-02, MUST-05.6; ADR-0005, section 3; ADR-0003, section 13).
import { assertTime } from "../advance/index.js";
import type { AutomatedStep, StepSource } from "../advance/index.js";
import type { Content, Pen, PenUpgrade } from "../content/index.js";
import { findOwned, findUnowned, replaceOwned } from "../owned/index.js";
import { firstListedLevels, gainXp, purchase } from "../progress/index.js";
import type { ProgressRules } from "../progress/index.js";
import { refuse } from "../state/index.js";
import type { Attempt, FarmState, Refused } from "../state/index.js";
import { countRoom, countStored, put, take } from "../storage/index.js";
import type { StorageRules } from "../storage/index.js";

/** A bought pen (ADR-0003, section 5: pens and troughs are stored facts). */
export interface OwnedPen {
	/** Portions of feed in the trough, from 0 to its capacity. Above 0, no animal is idle. */
	readonly trough: number;
	/**
	 * The trough's capacity once a trough upgrade is bought, stored then (ADR-0006, section 7).
	 * Absent until then: the pen's content `troughCapacity`, so a farm of rules version 1, which has
	 * no pen upgrades, keeps its shape (ADR-0006, section 8). Read it with `troughCapacityOf`.
	 */
	readonly troughCapacity?: number;
	/** One per animal, in slot order: an animal's slot is its position (MUST-10.6). */
	readonly animals: readonly Animal[];
	/** Products waiting in the pen until collected (MUST-02.4). */
	readonly products: number;
}

/** One animal of a pen. */
export type Animal =
	/** Waiting for feed: it eats the next portion that reaches the trough (MUST-02.3). */
	| { readonly status: "idle" }
	/**
	 * Has eaten a portion and produces as an automated step at `readyAt`, in ms, stored when it
	 * ate so a later rules version doesn't move it (ADR-0006, section 7; MUST-06.7).
	 */
	| { readonly status: "producing"; readonly readyAt: number };

/** The actions on pens (MUST-02). `pen` is an index in content order. */
export type PenAction =
	/** Buys the pen; refused once bought, so an action sent twice buys one pen. */
	| { readonly type: "buyPen"; readonly pen: number }
	/** Moves feed from the barn into the trough, up to its capacity (MUST-02.2). */
	| { readonly type: "feed"; readonly pen: number }
	/** Moves the waiting products the barn has room for to the barn (MUST-02.4). */
	| { readonly type: "collectProducts"; readonly pen: number }
	/** Buys the trough's next upgrade step, which raises its capacity (MUST-06.3). */
	| { readonly type: "upgradeTrough"; readonly pen: number }
	/** Buys the pen's next animal step, which adds one animal (MUST-06.3). */
	| { readonly type: "addAnimal"; readonly pen: number };

/** The pen rules for one content, prepared once in createSim. */
export interface PenRules {
	/** In content order. */
	readonly pens: readonly PenRule[];
	/** Content's `pensCollectWhatFits`: a collect takes what fits, in place of all or nothing. */
	readonly collectsWhatFits: boolean;
	readonly progress: ProgressRules;
	readonly storage: StorageRules;
}

/**
 * Copies what the rules read: each pen's and upgrade step's unlock Level, and its production time
 * in ms (D7).
 */
export function preparePenRules(
	content: Content,
	progress: ProgressRules,
	storage: StorageRules,
): PenRules {
	const levels = firstListedLevels(content, (level) => level.pens);
	const pens = content.pens.map((pen): PenRule => {
		const troughLevels = findStepLevels(content, pen.id, "trough");
		const animalLevels = findStepLevels(content, pen.id, "animals");
		return {
			id: pen.id,
			price: pen.price,
			level: levels.get(pen.id) ?? null,
			animals: pen.animals,
			feed: pen.feed,
			troughCapacity: pen.troughCapacity,
			product: pen.product,
			productionMs: pen.seconds * 1000,
			xp: pen.xp,
			upgrades: {
				trough: (pen.upgrades?.trough ?? []).map(({ price, capacity }, j) => ({
					price,
					capacity,
					level: troughLevels.get(String(j + 1)) ?? null,
				})),
				animals: (pen.upgrades?.animals ?? []).map(({ price }, j) => ({
					price,
					level: animalLevels.get(String(j + 1)) ?? null,
				})),
			},
		};
	});
	return { pens, collectsWhatFits: content.pensCollectWhatFits === true, progress, storage };
}

/** A new farm's pens: none bought, one entry per content pen (MUST-05.6). */
export function newPens(rules: PenRules): readonly (OwnedPen | null)[] {
	return rules.pens.map(() => null);
}

/**
 * Buys a pen with an empty trough, idle animals and no products, once the farm's Level unlocks
 * it, through the purchase rule (spec decision 1, MUST-05.6).
 */
export function buyPen(farm: FarmState, index: number, rules: PenRules): Attempt {
	const rule = findUnowned(farm.pens, rules.pens, index, describeNoPen);
	if ("refusal" in rule) return rule;

	const offer = { what: `The ${rule.id}`, level: rule.level, price: rule.price };
	const bought = purchase(farm, offer, rules.progress);
	if (!bought.ok) return bought;

	const animals = Array.from({ length: rule.animals }, () => idle);
	return { ok: true, state: replacePen(bought.state, index, { trough: 0, animals, products: 0 }) };
}

/**
 * Moves feed from the barn into the trough, up to its capacity, and idle animals eat from it at
 * once (MUST-02.2, 02.3). Refused if the trough is full or the barn holds none of its feed.
 */
export function feed(farm: FarmState, index: number, rules: PenRules): Attempt {
	const found = findPen(farm, index, rules);
	if ("refusal" in found) return found;

	const { rule, pen } = found;
	const room = troughCapacityOf(pen, rule) - pen.trough;
	if (room <= 0) {
		return refuse(`The ${rule.id}'s trough is full.`, { kind: "full", what: "trough" });
	}

	// As much as fits and the barn holds. With none held, ask for a full trough, so take's
	// refusal names the shortage.
	const inBarn = countStored(farm, rule.feed, rules.storage);
	const amount = inBarn === 0 ? room : Math.min(room, inBarn);
	const taken = take(farm, [{ good: rule.feed, amount }], `Feeding the ${rule.id}`, rules.storage);
	if (!taken.ok) return taken;

	const filled = { ...pen, trough: pen.trough + amount };
	return { ok: true, state: replacePen(taken.state, index, eat(filled, rule, farm.time)) };
}

/**
 * Moves the waiting products the barn has room for to the barn and gives XP for each, with the
 * level-up coins of any Level it reaches (MUST-02.4, 05.2, 05.4); the rest wait in the pen. Refused
 * if there are none or the barn is full. Before rules version 13, refused unless they all fit.
 */
export function collectProducts(farm: FarmState, index: number, rules: PenRules): Attempt {
	const found = findPen(farm, index, rules);
	if ("refusal" in found) return found;

	const { rule, pen } = found;
	if (pen.products === 0) {
		return refuse(`The ${rule.id} has nothing to collect.`, { kind: "nothingToCollect" });
	}

	// With no room, ask for them all, so put's refusal names what waits.
	const room = countRoom(farm, rule.product, rules.storage);
	const amount = rules.collectsWhatFits && room > 0 ? Math.min(room, pen.products) : pen.products;
	const goods = { good: rule.product, amount };
	const stored = put(farm, goods, `collecting from the ${rule.id}`, rules.storage);
	if (!stored.ok) return stored;

	const collected = replacePen(stored.state, index, { ...pen, products: pen.products - amount });
	return { ok: true, state: gainXp(collected, amount * rule.xp, rules.progress) };
}

/**
 * Buys the trough's next upgrade step, once the farm's Level unlocks it, through the purchase rule
 * (MUST-05.6, 06.3). The trough keeps its feed and every animal its stored finish time: only
 * production started after it can use the larger trough (MUST-06.7).
 */
export function upgradeTrough(farm: FarmState, index: number, rules: PenRules): Attempt {
	return buyUpgrade(farm, index, rules, "trough", (pen, rule, step) => ({
		...pen,
		troughCapacity: rule.upgrades.trough[step - 1]?.capacity ?? troughCapacityOf(pen, rule),
	}));
}

/**
 * Buys the pen's next animal step, once the farm's Level unlocks it, through the purchase rule
 * (MUST-05.6, 06.3). The new animal eats at once if the trough holds feed (MUST-02.3); the others
 * keep their stored finish times (MUST-06.7).
 */
export function addAnimal(farm: FarmState, index: number, rules: PenRules): Attempt {
	return buyUpgrade(farm, index, rules, "animals", (pen, rule) =>
		eat({ ...pen, animals: [...pen.animals, idle] }, rule, farm.time),
	);
}

/**
 * The step of `upgrade` a bought pen buys next, from 1, and its price, or null at the pen's maximum
 * (MUST-06.3). It reads a content pen as the rules do, so the client shows the price the rules
 * charge (MUST-12).
 */
export function findNextUpgrade(
	pen: Pick<Pen, "troughCapacity" | "animals" | "upgrades">,
	owned: OwnedPen,
	upgrade: PenUpgrade,
): { readonly step: number; readonly price: number } | null {
	const steps = pen.upgrades?.[upgrade] ?? [];
	// Trough steps raise the capacity strictly (the content check), so the steps bought are the
	// ones at or below the stored capacity; each animal step added one animal.
	const capacity = troughCapacityOf(owned, pen);
	const bought =
		upgrade === "trough"
			? (pen.upgrades?.trough ?? []).filter((step) => step.capacity <= capacity).length
			: owned.animals.length - pen.animals;
	const next = steps[bought];
	return next === undefined ? null : { step: bought + 1, price: next.price };
}

/** The portions a bought pen's trough holds: its stored capacity, or else its content's. */
export function troughCapacityOf(owned: OwnedPen, pen: Pick<Pen, "troughCapacity">): number {
	return owned.troughCapacity ?? pen.troughCapacity;
}

/**
 * Creates the producing source: an animal produces at its `readyAt`, then eats the next portion if
 * the trough holds one (MUST-02.3). A step's index is its pen's and its slot the animal's, so keys
 * stay unique. The next portion's time is read from the rules running at the time the animal
 * produces (ADR-0006, section 4); a portion already eaten keeps its stored time (section 7).
 */
export function createProducing(rules: PenRules): StepSource<FarmState> {
	return {
		steps: (farm) =>
			farm.pens.flatMap((pen, index) =>
				(pen?.animals ?? []).flatMap((animal, slot): AutomatedStep[] =>
					animal.status === "producing"
						? [{ at: animal.readyAt, kind: "produce", index, slot }]
						: [],
				),
			),
		run: (farm, step) => {
			const pen = farm.pens[step.index] ?? null;
			const rule = rules.pens[step.index];
			if (pen?.animals[step.slot]?.status !== "producing" || rule === undefined) return farm;

			const animals = pen.animals.map((animal, slot) => (slot === step.slot ? idle : animal));
			const produced = { ...pen, animals, products: pen.products + 1 };
			return replacePen(farm, step.index, eat(produced, rule, step.at));
		},
	};
}

interface PenRule {
	readonly id: string;
	readonly price: number;
	/** The Level that unlocks it, or null if none does. */
	readonly level: number | null;
	readonly animals: number;
	readonly feed: string;
	readonly troughCapacity: number;
	readonly product: string;
	readonly productionMs: number;
	readonly xp: number;
	/** Its upgrade steps, each with the Level that unlocks it (null: none does); none in version 1. */
	readonly upgrades: {
		readonly trough: readonly (UpgradeStepRule & { readonly capacity: number })[];
		readonly animals: readonly UpgradeStepRule[];
	};
}

interface UpgradeStepRule {
	readonly price: number;
	readonly level: number | null;
}

/** How a step is named in a refusal ("The chickenPen's animal 4"), and why there is no next one. */
const upgradeNames = {
	trough: {
		step: (step: number) => `trough upgrade ${String(step)}`,
		maximum: (id: string) => `The ${id}'s trough is as large as it gets.`,
	},
	animals: {
		step: (step: number, rule: PenRule) => `animal ${String(rule.animals + step)}`,
		maximum: (id: string) => `The ${id} holds as many animals as it can.`,
	},
} as const satisfies Record<
	PenUpgrade,
	{ step: (step: number, rule: PenRule) => string; maximum: (id: string) => string }
>;

/**
 * Buys the next step of `upgrade` on a bought pen through the purchase rule, and sets the pen
 * `upgraded` returns. Refused at the pen's maximum, which is every step in rules version 1.
 */
function buyUpgrade(
	farm: FarmState,
	index: number,
	rules: PenRules,
	upgrade: PenUpgrade,
	upgraded: (pen: OwnedPen, rule: PenRule, step: number) => OwnedPen,
): Attempt {
	const found = findPen(farm, index, rules);
	if ("refusal" in found) return found;

	const { rule, pen } = found;
	const next = findNextUpgrade(rule, pen, upgrade);
	if (next === null) return refuse(upgradeNames[upgrade].maximum(rule.id), { kind: "maxed" });

	const offer = {
		what: `The ${rule.id}'s ${upgradeNames[upgrade].step(next.step, rule)}`,
		level: rule.upgrades[upgrade][next.step - 1]?.level ?? null,
		price: next.price,
	};
	const paid = purchase(farm, offer, rules.progress);
	if (!paid.ok) return paid;

	return { ok: true, state: replacePen(paid.state, index, upgraded(pen, rule, next.step)) };
}

/** The Level that first lists each step of one pen's `upgrade`, by its step number as a string. */
function findStepLevels(
	content: Content,
	pen: string,
	upgrade: PenUpgrade,
): ReadonlyMap<string, number> {
	return firstListedLevels(content, (level) =>
		(level.penUpgrades ?? []).flatMap((listed) =>
			listed.pen === pen && listed.upgrade === upgrade ? [String(listed.step)] : [],
		),
	);
}

const idle = { status: "idle" } as const;

/**
 * Idle animals eat from the trough at `time`, one portion each, in slot order (MUST-10.6), until
 * it is empty. Each stores when it will produce, read from content now (ADR-0006, section 7).
 */
function eat(pen: OwnedPen, rule: PenRule, time: number): OwnedPen {
	let { trough } = pen;
	const animals = pen.animals.map((animal): Animal => {
		if (animal.status !== "idle" || trough === 0) return animal;

		trough -= 1;
		const readyAt = time + rule.productionMs;
		assertTime(readyAt);
		return { status: "producing", readyAt };
	});
	return { ...pen, trough, animals };
}

/**
 * Why there is no pen at `index`. Players count pens from 1, so an index that can't name a pen
 * (negative or not an integer) gets no number.
 */
function describeNoPen(index: number): string {
	return Number.isSafeInteger(index) && index >= 0
		? `There is no pen ${String(index + 1)}.`
		: "There is no such pen.";
}

/** The bought pen at `index` and its rule, or the refusal saying why there is none. */
function findPen(
	farm: FarmState,
	index: number,
	rules: PenRules,
): { rule: PenRule; pen: OwnedPen } | Refused {
	const found = findOwned(farm.pens, rules.pens, index, describeNoPen);
	return "refusal" in found ? found : { rule: found.rule, pen: found.owned };
}

/** Sets the pen at `index` (see `replaceOwned`). */
function replacePen(farm: FarmState, index: number, pen: OwnedPen): FarmState {
	return { ...farm, pens: replaceOwned(farm.pens, index, pen) };
}
