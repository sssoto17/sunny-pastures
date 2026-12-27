import {
	capacityOf,
	currentContent,
	findNextStorageUpgrade,
	type FarmState,
	type OrderSlot,
	type Recipe,
	type StoreId,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { findGoodStore, type FarmStorage } from "@/client/store";
import { findUnlockLevel } from "@/client/unlocks";
import {
	capitalise,
	listGoods,
	nameAnimal,
	nameGood,
	nameStore,
	phraseFed,
	phraseGoodOrigin,
	phraseOrderAsk,
	phraseStoreContents,
	phraseUpgrade,
	phraseUpgradeRefusal,
	upgradeWords,
} from "@/components/words";

// Storage's presentation model (ADR-0010, section 4a; #1265, decided in #1146): the store cards,
// the grid of every good, and the picked good's or store's details, derived from the farm's storage,
// its Level, the order board and content. Whether an upgrade can be bought, and why not, is the
// sim's dry run, never a rule restated here (MUST-12). Pure, so a test reads it without a render.

/** The stores in the dialog's order: the barn first, since the tile is the barn (#911). */
const storeIds = ["barn", "silo"] as const satisfies readonly StoreId[];

/** What the player has picked: a good in the grid or a store card (#1146, C1). */
export type StoragePick =
	{ readonly kind: "good"; readonly id: string } | { readonly kind: "store"; readonly id: StoreId };

/** A store's next upgrade, or none once it holds as much as it can. */
export type UpgradeOffer =
	| { readonly kind: "max" }
	| {
			readonly kind: "step";
			readonly price: number;
			/** The capacity now, and after the step. */
			readonly from: number;
			readonly to: number;
			/** Why it can't be bought now, in words; null when it can. */
			readonly reason: string | null;
			/** The upgrade as a screen reader hears it, with the reason. */
			readonly label: string;
	  };

/** The small ↑ on a store card: barn red only when the store is full and can be upgraded now. */
export type UpgradeMarkState = "hot" | "quiet" | "faded" | "done";

export interface StoreCard {
	readonly id: StoreId;
	readonly name: string;
	readonly used: number;
	readonly capacity: number;
	/** "75 / 75", shown. */
	readonly value: string;
	/** "75 of 75", for the meter's screen-reader value. */
	readonly valueLabel: string;
	readonly mark: UpgradeMarkState;
	/** The card's name for a screen reader: its fill, then its upgrade. */
	readonly label: string;
}

export interface GridGood {
	readonly id: string;
	readonly name: string;
	readonly count: number;
	readonly store: StoreId;
	readonly label: string;
}

export interface GoodDetails {
	readonly id: string;
	readonly name: string;
	readonly count: number;
	/** "From the chicken pen, kept in the barn". */
	readonly origin: string;
	/** "The chickens", for a feed; null for any other good. */
	readonly feeds: string | null;
	/** The goods it goes into, unlocked at the farm's Level. */
	readonly makes: readonly { readonly id: string; readonly name: string }[];
	readonly orders: { readonly tone: "ok" | "short" | "none"; readonly words: string };
}

export interface StoreDetails {
	readonly id: StoreId;
	readonly name: string;
	readonly value: string;
	/** What lands in it. */
	readonly contents: string;
	readonly offer: UpgradeOffer;
}

/** The store's next upgrade: its price and capacity from the sim, and the sim's reason (MUST-12). */
export function findOffer(farm: FarmState, store: StoreId): UpgradeOffer {
	const next = findNextStorageUpgrade(farm, store, currentContent[store]);
	if (next === null) return { kind: "max" };

	const tried = checkAction(farm, { type: "upgradeStorage", store });
	const reason = tried.ok ? null : phraseUpgradeRefusal(tried.refusal);
	return {
		kind: "step",
		price: next.price,
		from: capacityOf(farm, store, currentContent[store]),
		to: next.capacity,
		reason,
		label: phraseUpgrade(store, next.capacity, next.price, reason),
	};
}

/** The barn's and the silo's cards, each with its fill and the state of its ↑. */
export function listStoreCards(
	storage: FarmStorage,
	offers: Readonly<Record<StoreId, UpgradeOffer>>,
): readonly StoreCard[] {
	return storeIds.map((id) => {
		const { used, capacity } = storage[id];
		const offer = offers[id];
		const valueLabel = `${String(used)} of ${String(capacity)}`;
		return {
			id,
			name: nameStore(id),
			used,
			capacity,
			value: `${String(used)} / ${String(capacity)}`,
			valueLabel,
			mark: findMark(offer, used >= capacity),
			label: `${nameStore(id)}, ${valueLabel}. ${offer.kind === "max" ? upgradeWords.done : offer.label}`,
		};
	});
}

/**
 * Every good the farm can make at `level`, and any it holds besides, in production order: a good
 * it has none of shows 0 (#1146: the grid shows what there is to get, not only what is stored).
 */
export function listGrid(storage: FarmStorage, level: number): readonly GridGood[] {
	const counts: Record<string, number> = {};
	for (const good of contentGoods) {
		const unlocked = findGoodLevel(good);
		if (unlocked !== null && unlocked <= level) counts[good] = 0;
	}
	Object.assign(counts, storage.silo.goods, storage.barn.goods);
	return listGoods(counts).map((good) => ({
		...good,
		store: findGoodStore(good.id),
		label: `${good.name}: ${String(good.count)}`,
	}));
}

/** What the dialog picks on opening: the first good the farm holds, else the grid's first. */
export function findFirstPick(grid: readonly GridGood[]): StoragePick {
	const good = grid.find((each) => each.count > 0) ?? grid[0];
	return good === undefined ? { kind: "store", id: "barn" } : { kind: "good", id: good.id };
}

/** A good's details: where it comes from, what it makes or feeds, and what the orders ask. */
export function findGoodDetails(
	good: string,
	storage: FarmStorage,
	level: number,
	board: readonly OrderSlot[],
): GoodDetails {
	const store = findGoodStore(good);
	const count = storage[store].goods[good] ?? 0;
	const asked = board.reduce(
		(sum, slot) =>
			slot.status === "open"
				? sum + slot.order.goods.reduce((n, each) => n + (each.good === good ? each.amount : 0), 0)
				: sum,
		0,
	);
	const isOrdered = currentContent.orderGoods.some((each) => each.good === good);
	const animals = currentContent.pens
		.filter((pen) => pen.feed === good && isUnlocked(findPenLevel(pen.id), level))
		.map((pen) => nameAnimal(pen.id, 2));
	return {
		id: good,
		name: capitalise(nameGood(good, 2)),
		count,
		origin: phraseGoodOrigin(good, store),
		feeds: animals.length === 0 ? null : phraseFed(animals),
		makes: listMade(good, level),
		orders: {
			tone: findAskTone(asked, count),
			words: phraseOrderAsk(asked, count, isOrdered),
		},
	};
}

/** A store's details: its fill, what lands there and its upgrade. */
export function findStoreDetails(
	store: StoreId,
	storage: FarmStorage,
	offer: UpgradeOffer,
): StoreDetails {
	const { used, capacity } = storage[store];
	return {
		id: store,
		name: nameStore(store),
		value: `${String(used)} / ${String(capacity)}`,
		contents: phraseStoreContents(store),
		offer,
	};
}

/** Every recipe in content, with the facility that makes it, in content order. */
const recipes: readonly { readonly facility: string; readonly recipe: Recipe }[] =
	currentContent.facilities.flatMap((facility) =>
		Object.values<Recipe>(facility.recipes).map((recipe) => ({ facility: facility.id, recipe })),
	);

/** Every good content names, crops first: what plots grow, facilities make and pens produce. */
const contentGoods: readonly string[] = [
	...Object.keys(currentContent.crops),
	...recipes.map(({ recipe }) => recipe.output.good),
	...currentContent.pens.map((pen) => pen.product),
];

function findAskTone(asked: number, has: number): GoodDetails["orders"]["tone"] {
	if (asked === 0) return "none";

	return asked > has ? "short" : "ok";
}

function findMark(offer: UpgradeOffer, isFull: boolean): UpgradeMarkState {
	if (offer.kind === "max") return "done";
	if (offer.reason !== null) return "faded";

	return isFull ? "hot" : "quiet";
}

/** The goods `good` goes into, by their recipes, once the farm's Level makes them. */
function listMade(good: string, level: number): GoodDetails["makes"] {
	const made = recipes.flatMap(({ facility, recipe }) =>
		recipe.inputs.some((input) => input.good === good) &&
		isUnlocked(findRecipeLevel(facility, recipe.tier), level)
			? [recipe.output.good]
			: [],
	);
	return [...new Set(made)].map((id) => ({ id, name: capitalise(nameGood(id, 2)) }));
}

/** The first Level at which the farm can make `good`, by any of its sources; null if none. */
function findGoodLevel(good: string): number | null {
	const levels = [
		findUnlockLevel((row) => row.crops.includes(good)),
		...recipes
			.filter(({ recipe }) => recipe.output.good === good)
			.map(({ facility, recipe }) => findRecipeLevel(facility, recipe.tier)),
		...currentContent.pens.filter((pen) => pen.product === good).map((pen) => findPenLevel(pen.id)),
	].filter((each) => each !== null);
	return levels.length === 0 ? null : Math.min(...levels);
}

/** A recipe's Level: its facility's, or its tier's when that comes later. */
function findRecipeLevel(facility: string, tier: number): number | null {
	const bought = findUnlockLevel((row) => row.facilities.includes(facility));
	if (tier === 1 || bought === null) return bought;

	const tiered = findUnlockLevel((row) =>
		row.tiers.some((each) => each.facility === facility && each.tier === tier),
	);
	return tiered === null ? null : Math.max(bought, tiered);
}

function findPenLevel(pen: string): number | null {
	return findUnlockLevel((row) => row.pens.includes(pen));
}

function isUnlocked(unlockLevel: number | null, level: number): boolean {
	return unlockLevel !== null && unlockLevel <= level;
}
