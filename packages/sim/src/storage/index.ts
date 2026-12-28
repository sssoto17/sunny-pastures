// Storage: the silo and the barn, and putting goods in and taking them out (MUST-06.4; ADR-0005,
// section 3). Harvesting, starting jobs and collecting them share these rules (#84).
import type { Content, GoodCount, Store, StoreId } from "../content/index.js";
import { firstListedLevels, purchase } from "../progress/index.js";
import type { ProgressRules } from "../progress/index.js";
import { refuse } from "../state/index.js";
import type { Attempt, FarmState } from "../state/index.js";

/** The storage rules for one content, prepared once in createSim. */
export interface StorageRules {
	readonly stores: Readonly<Record<StoreId, StoreRule>>;
	/** The goods the silo holds; the barn holds every other good (MUST-06.4). */
	readonly crops: ReadonlySet<string>;
}

/** Buys the next step of a store's upgrades, which raises its capacity (MUST-06.4; #866). */
export interface StorageAction {
	readonly type: "upgradeStorage";
	readonly store: StoreId;
}

/** Copies what the rules read, so a later change to the content object can't reach them. */
export function prepareStorageRules(content: Content): StorageRules {
	const prepare = (id: StoreId): StoreRule => {
		const levels = firstListedLevels(content, (level) =>
			(level.storageUpgrades ?? []).flatMap(({ store, step }) =>
				store === id ? [String(step)] : [],
			),
		);
		const steps = content[id].upgrades ?? [];
		return {
			capacity: content[id].capacity,
			upgrades: steps.map(({ price, capacity }, j) => ({
				price,
				capacity,
				level: levels.get(String(j + 1)) ?? null,
			})),
		};
	};
	return {
		stores: { silo: prepare("silo"), barn: prepare("barn") },
		crops: new Set(Object.keys(content.crops)),
	};
}

/**
 * The capacity a store holds: the farm's stored capacity once an upgrade step is bought (ADR-0006,
 * section 7), and the content's until then.
 */
export function capacityOf(
	farm: Pick<FarmState, `${StoreId}Capacity`>,
	id: StoreId,
	store: Pick<Store, "capacity">,
): number {
	return farm[`${id}Capacity`] ?? store.capacity;
}

/** The step a store buys next, from 1, with its price and capacity, or null at its last step. */
export function findNextStorageUpgrade(
	farm: Pick<FarmState, `${StoreId}Capacity`>,
	id: StoreId,
	store: Store,
): { readonly step: number; readonly price: number; readonly capacity: number } | null {
	const capacity = capacityOf(farm, id, store);
	// Steps raise the capacity strictly (the content check), so the steps bought are those reached.
	const steps = store.upgrades ?? [];
	const bought = steps.filter((step) => step.capacity <= capacity).length;
	const next = steps[bought];
	return next === undefined ? null : { step: bought + 1, ...next };
}

/**
 * Buys a store's next upgrade step through the purchase rule (MUST-05.6, 06.4), and stores the
 * capacity it reaches: goods already held stay, and every later put reads it.
 */
export function upgradeStorage(
	farm: FarmState,
	id: StoreId,
	rules: StorageRules,
	progress: ProgressRules,
): Attempt {
	// Object.hasOwn: a request's id that names no store is refused, never read off the prototype.
	if (!Object.hasOwn(rules.stores, id)) {
		return refuse("There is no such store.", { kind: "unknown" });
	}

	const rule = rules.stores[id];
	const next = findNextStorageUpgrade(farm, id, rule);
	if (next === null) return refuse(`The ${id} holds as much as it can.`, { kind: "maxed" });

	const level = rule.upgrades[next.step - 1]?.level ?? null;
	const offer = { what: `The ${id}'s upgrade ${String(next.step)}`, level, price: next.price };
	const paid = purchase(farm, offer, progress);
	return paid.ok ? { ok: true, state: { ...paid.state, [`${id}Capacity`]: next.capacity } } : paid;
}

/**
 * Puts `goods` in the good's store. Refused if the store can't hold them all; `what` names the
 * cause in the refusal, as the subject of a sentence ("the harvest").
 */
export function put(farm: FarmState, goods: GoodCount, what: string, rules: StorageRules): Attempt {
	const store = findStore(goods.good, rules);
	const room = countRoom(farm, goods.good, rules);
	if (goods.amount > room) {
		const unit = store === "silo" ? "crop" : "good";
		return refuse(
			`The ${store} has room for ${String(room)} more ${unit}${room === 1 ? "" : "s"}, and ${what} needs room for ${String(goods.amount)} ${goods.good}.`,
			{ kind: "room", store, short: goods.amount - room },
		);
	}

	return {
		ok: true,
		state: setCount(farm, store, goods.good, countHeld(farm, store, goods.good) + goods.amount),
	};
}

/**
 * Takes every input from its store, in list order. Refused, naming the first input that is short,
 * unless the farm holds them all; `what` names the cause ("Making bread").
 */
export function take(
	farm: FarmState,
	inputs: readonly GoodCount[],
	what: string,
	rules: StorageRules,
): Attempt {
	let current = farm;
	for (const { good, amount } of inputs) {
		const store = findStore(good, rules);
		const held = countHeld(current, store, good);
		if (held < amount) {
			return refuse(
				`${what} needs ${String(amount)} ${good}, and the ${store} has ${String(held)}.`,
				{ kind: "goods", good, short: amount - held },
			);
		}

		current = setCount(current, store, good, held - amount);
	}
	return { ok: true, state: current };
}

/** How many of `good` the farm holds, in the good's store (#86: feeding fills a trough from it). */
export function countStored(farm: FarmState, good: string, rules: StorageRules): number {
	return countHeld(farm, findStore(good, rules), good);
}

/** How many more of `good` its store has room for (#1566: a pen's products move as far as they fit). */
export function countRoom(farm: FarmState, good: string, rules: StorageRules): number {
	const store = findStore(good, rules);
	return capacityOf(farm, store, rules.stores[store]) - sumGoods(farm[store]);
}

interface StoreRule {
	readonly capacity: number;
	/** Each step with the Level that unlocks it (null: none does); none before rules version 3. */
	readonly upgrades: readonly {
		readonly price: number;
		readonly capacity: number;
		readonly level: number | null;
	}[];
}

function findStore(good: string, rules: StorageRules): StoreId {
	return rules.crops.has(good) ? "silo" : "barn";
}

function countHeld(farm: FarmState, store: StoreId, good: string): number {
	return farm[store][good] ?? 0;
}

/** A store's fill. A sum, so the order of the goods' keys can't matter (MUST-10.6). */
function sumGoods(goods: FarmState[StoreId]): number {
	return Object.values(goods).reduce((total, held) => total + held, 0);
}

/** A good has a key only while its count is above 0, so equal farms hash equally (state/). */
function setCount(farm: FarmState, store: StoreId, good: string, held: number): FarmState {
	const others = Object.entries(farm[store]).filter(([key]) => key !== good);
	const goods = Object.fromEntries(held > 0 ? [...others, [good, held]] : others);
	return { ...farm, [store]: goods };
}
