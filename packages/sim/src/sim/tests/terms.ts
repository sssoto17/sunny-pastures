// What a content promises, as the property harness expects it (#1429): prices, unlock Levels, job
// times and bounds as plain tables, read from the content apart from the rules' own preparation, so
// the properties run over any content. terms.test.ts holds the slice's to numbers written out by hand.
import type { AddOn, Content, FarmState, GoodCount, LevelRow, StoreId } from "../../index.js";
import type { OrderTerm } from "./orderTerms.js";

/** Something a farm buys: its price, and the Level that unlocks it. */
export interface Offer {
	readonly price: number;
	readonly level: number;
}

/** An upgrade step that raises a capacity, to `capacity`. */
export interface CapacityStep extends Offer {
	readonly capacity: number;
}

export interface RecipeTerms {
	/** The facility that makes it, and the lowest tier that does (MUST-03.1). */
	readonly facility: number;
	readonly tier: number;
	readonly inputs: readonly GoodCount[];
	readonly output: GoodCount;
	/** A job's time at tiers 1, 2 and 3, in whole seconds rounded down (#85). */
	readonly ms: readonly number[];
	/** The time of its facility's first job ever, at any tier; null when it takes `ms` (#1439). */
	readonly firstMs: number | null;
	readonly xp: number;
}

export interface PenTerms extends Offer {
	readonly animals: number;
	readonly feed: string;
	readonly product: string;
	readonly layMs: number;
	readonly xp: number;
	readonly troughCapacity: number;
	readonly troughSteps: readonly CapacityStep[];
	readonly animalSteps: readonly Offer[];
}

export interface Terms {
	readonly crops: Content["crops"];
	/** At each Level: the most plots, the board's slots, and a slot's wait once emptied. */
	readonly mostPlots: readonly number[];
	readonly boardSlots: readonly number[];
	readonly deliveredMs: readonly number[];
	readonly discardedMs: readonly number[];
	readonly plotPrices: readonly number[];
	/** Each facility's tiers, tier 1 (the facility itself) first. */
	readonly tiers: readonly (readonly (Offer & { readonly slots: number })[])[];
	readonly addOns: Readonly<Record<AddOn, Offer>>;
	/** Whether add-ons switch on and off, and the Loop's recipe is picked (#1144). */
	readonly isSwitched: boolean;
	/** Whether a pen's collect takes what the barn has room for, not all or nothing (#1566). */
	readonly collectsWhatFits: boolean;
	readonly recipes: ReadonlyMap<string, RecipeTerms>;
	readonly pens: readonly PenTerms[];
	readonly stores: Readonly<
		Record<StoreId, { readonly capacity: number; readonly steps: readonly CapacityStep[] }>
	>;
	readonly orders: ReadonlyMap<string, OrderTerm>;
	/** The Level a farm with `xp` is at (MUST-05.3). */
	readonly levelAt: (xp: number) => number;
	/** The level-up coins paid in all by the time a farm has `xp` (MUST-05.4). */
	readonly paidAt: (xp: number) => number;
	/** Whether the farm can make `good` now (`GLOSSARY.md`, "Producible"). */
	readonly isProducible: (farm: FarmState, good: string) => boolean;
}

export function readTerms(content: Content): Terms {
	const { levels } = content;
	/** The first Level whose row `has` it; NaN, which no Level reaches, when none does. */
	const levelOf = (has: (row: LevelRow) => boolean): number => {
		const row = levels.findIndex(has);
		return row === -1 ? NaN : row + 1;
	};
	/** At each Level, `count` summed over the rows up to it. */
	const sumTo = (count: (row: LevelRow) => number, start = 0): number[] =>
		levels.map((_row, i) =>
			levels.slice(0, i + 1).reduce((total, row) => total + count(row), start),
		);
	const paidBy = sumTo((row) => row.coins);
	const levelAt = (xp: number): number => levels.filter((row) => row.xp <= xp).length;
	const mostPlots = sumTo((row) => row.plots, content.start.plots);
	const recipes = new Map(content.facilities.flatMap(listRecipes));
	const readAddOn = (addOn: AddOn): Offer => ({
		...content.addOns[addOn],
		level: levelOf((row) => row.addOns.includes(addOn)),
	});
	const readStore = (store: StoreId): Terms["stores"][StoreId] => ({
		capacity: content[store].capacity,
		steps: (content[store].upgrades ?? []).map((step, i) => ({
			...step,
			level: levelOf((row) =>
				(row.storageUpgrades ?? []).some((up) => up.store === store && up.step === i + 1),
			),
		})),
	});

	return {
		crops: content.crops,
		mostPlots,
		boardSlots: sumTo((row) => row.orderSlots),
		deliveredMs: levels.map((row) => row.refillSeconds.delivered * 1000),
		discardedMs: levels.map((row) => row.refillSeconds.discarded * 1000),
		plotPrices: listPlotPrices(content, (mostPlots.at(-1) ?? NaN) - content.start.plots),
		tiers: content.facilities.map(({ id, price, slots, tiers }) => [
			{ price, slots, level: levelOf((row) => row.facilities.includes(id)) },
			...tiers.map((tier, i) => ({
				price: tier.price,
				slots: tier.slots,
				level: levelOf((row) =>
					row.tiers.some((listed) => listed.facility === id && listed.tier === i + 2),
				),
			})),
		]),
		addOns: {
			loop: readAddOn("loop"),
			collector: readAddOn("collector"),
		},
		isSwitched: content.addOnSwitches ?? false,
		collectsWhatFits: content.pensCollectWhatFits ?? false,
		recipes,
		pens: content.pens.map(({ id, seconds, upgrades, ...pen }) => {
			const stepLevel = (upgrade: "trough" | "animals", i: number): number =>
				levelOf((row) =>
					(row.penUpgrades ?? []).some(
						(up) => up.pen === id && up.upgrade === upgrade && up.step === i + 1,
					),
				);
			return {
				...pen,
				level: levelOf((row) => row.pens.includes(id)),
				layMs: seconds * 1000,
				troughSteps: (upgrades?.trough ?? []).map((step, i) => ({
					...step,
					level: stepLevel("trough", i),
				})),
				animalSteps: (upgrades?.animals ?? []).map((step, i) => ({
					...step,
					level: stepLevel("animals", i),
				})),
			};
		}),
		stores: { silo: readStore("silo"), barn: readStore("barn") },
		orders: new Map(
			content.orderGoods.map(({ good, ...term }) => [
				good,
				{ ...term, level: levelOf((row) => row.orderGoods.includes(good)) },
			]),
		),
		levelAt,
		paidAt: (xp) => paidBy[levelAt(xp) - 1] ?? NaN,
		isProducible: (farm, good) =>
			levels.slice(0, levelAt(farm.xp)).some((row) => row.crops.includes(good)) ||
			[...recipes.values()].some(
				({ facility, tier, output }) =>
					output.good === good && (farm.facilities[facility]?.tier ?? 0) >= tier,
			) ||
			content.pens.some(({ product }, i) => product === good && farm.pens[i] !== null),
	};
}

/** A facility's recipes by id, with each one's time at every tier (MUST-06.2). */
function listRecipes(
	{ tiers, recipes }: Content["facilities"][number],
	facility: number,
): [string, RecipeTerms][] {
	const perMille = [1000, ...tiers.map(({ timePerMille }) => timePerMille)];
	return Object.entries(recipes).map(([id, { seconds, firstJobSeconds, ...recipe }]) => [
		id,
		{
			...recipe,
			facility,
			ms: perMille.map((part) => Math.floor((seconds * part) / 1000) * 1000),
			firstMs: firstJobSeconds === undefined ? null : firstJobSeconds * 1000,
		},
	]);
}

/** The prices of the first `count` plots beyond the start, each grown from the one before. */
function listPlotPrices({ plotPrice }: Content, count: number): number[] {
	const prices: number[] = [];
	for (let price = plotPrice.first; prices.length < count;) {
		prices.push(price);
		price = Math.floor((price * plotPrice.growthPerMille) / 1000);
	}
	return prices;
}
