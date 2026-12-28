// Content is data handed to createSim, never imported by the rules (ADR-0003, section 1, D5). The
// values are the admin's (spec, "How to read this spec"; CONSTRAINTS.md, "Content change" row):
// approved for the wheat slice on 11 Nov (#82), and the Level table and plot prices on 11 Nov (#83);
// the barn, the facilities and their recipes chosen by #84's lane (11 Nov, its PRs' "Decided by the
// lane"); the chicken pen chosen by #86's lane, the tiers and cookies by #85's, the order board by
// #87's, and the add-ons' prices and Levels by #88's (11 Nov, their PRs' "Decided by the lane").
// All to be tuned after playtest 1. `checkContent` holds any content to the rules it must keep
// (#89); its rule groups are private siblings.
import { checkUniqueIds, checkUnlocks } from "./levelTable.js";
import { checkNumbers, checkTimers } from "./numbers.js";
import { checkOrderGoods, checkOrderSlots, checkOrderXp, checkRefillDelays } from "./orders.js";
import { checkPens } from "./pens.js";
import { checkCrops, checkGoodsUsed, checkRoutes, checkSliceRecipes } from "./production.js";
import { checkPlotPrices, checkThresholds, checkWheat } from "./progression.js";
import { checkOrderFits, checkStartBarn, checkStorageSteps } from "./storage.js";
import { checkTiers, checkTierTimes } from "./tiers.js";
import { checkUnlockOrder } from "./unlockOrder.js";

/** What the rules read: every number is a safe integer, and grow times are whole seconds (MUST-10.4). */
export interface Content {
	/** A new farm (spec decision 5). */
	readonly start: { readonly coins: number; readonly plots: number };
	/** The silo holds at most `capacity` crops in all (MUST-06.4). */
	readonly silo: Store;
	/** The barn holds at most `capacity` goods in all: every good that isn't a crop (MUST-06.4). */
	readonly barn: Store;
	/** Crops by good id. */
	readonly crops: Readonly<Record<string, Crop>>;
	/**
	 * The Level table, Level 1 first: row i is Level i + 1 (MUST-05.3). Each row lists what reaching
	 * it adds (MUST-05.4). Level 1's XP is 0, and the thresholds rise strictly (MUST-10.4).
	 */
	readonly levels: readonly LevelRow[];
	/**
	 * What the plots beyond the start cost (MUST-06.1): the first `first` coins, and each next one
	 * `growthPerMille` / 1000 times the one before, rounded down (D16: integers only, no Math.pow).
	 */
	readonly plotPrice: {
		readonly first: number;
		readonly growthPerMille: number;
	};
	/** The facilities, in content order: a facility's index here is its index in the state (D12). */
	readonly facilities: readonly Facility[];
	/** The animal pens, in content order: a pen's index here is its index in the state (D12). */
	readonly pens: readonly Pen[];
	/** Each add-on's price in coins, the same for every facility (MUST-06.5, 06.6; #88). */
	readonly addOns: Readonly<Record<AddOn, { readonly price: number }>>;
	/**
	 * Each bought add-on has its own on/off switch, and the Loop loops a recipe the player picks
	 * (#1144). Absent before rules version 4: add-ons are always on and the Loop restarts the last
	 * recipe, a missing switch meaning the old behaviour (ADR-0006, section 8).
	 */
	readonly addOnSwitches?: boolean;
	/**
	 * Collecting from a pen moves as many products as the barn has room for and leaves the rest
	 * (#1566). Absent before rules version 13: it is refused unless they all fit, a missing switch
	 * meaning the old behaviour (ADR-0006, section 8).
	 */
	readonly pensCollectWhatFits?: boolean;
	/**
	 * What orders may ask for and pay (MUST-04.2), in content order: draws pick from this order,
	 * never from object keys (MUST-10.6).
	 */
	readonly orderGoods: readonly OrderGood[];
}

/**
 * The add-ons a facility can have (`GLOSSARY.md`, "Add-on"): the Loop starts its recipe again
 * (MUST-06.5), and Auto Collect (id `collector`) moves its finished goods into storage (MUST-06.6).
 */
export type AddOn = "loop" | "collector";

/** One Level of the Level table: what reaching it takes, pays and unlocks. */
export interface LevelRow {
	/** The XP that reaches it. */
	readonly xp: number;
	/** The level-up coins it pays once, when reached (MUST-05.4); Level 1's are never paid. */
	readonly coins: number;
	/** Crop ids it unlocks for planting (MUST-01.1, 01.5). */
	readonly crops: readonly string[];
	/** How many more plots it allows the farm to buy (MUST-06.1). */
	readonly plots: number;
	/** Facility ids it unlocks for buying (MUST-05.6). */
	readonly facilities: readonly string[];
	/** Pen ids it unlocks for buying (spec decision 1, MUST-05.6). */
	readonly pens: readonly string[];
	/** Add-ons it unlocks for buying, for every facility (MUST-05.5, 05.6; #88). */
	readonly addOns: readonly AddOn[];
	/** Facility tiers it unlocks for buying (MUST-05.5, 06.2; #85). */
	readonly tiers: readonly FacilityTier[];
	/** How many more order slots it gives the board (MUST-04.1): Level 1's are the board's first. */
	readonly orderSlots: number;
	/** Goods it unlocks for orders, by the ids in `orderGoods` (MUST-04.2; `GLOSSARY.md`, "Unlocked"). */
	readonly orderGoods: readonly string[];
	/**
	 * Pen upgrade steps it unlocks for buying (MUST-05.5, 06.3). Absent in rules version 1, which
	 * has no pen upgrades: a missing switch means the old behaviour (ADR-0006, section 8).
	 */
	readonly penUpgrades?: readonly PenUpgradeStep[];
	/** Storage upgrade steps it unlocks for buying (MUST-05.5, 06.4); absent before version 3. */
	readonly storageUpgrades?: readonly StorageUpgradeStep[];
	/**
	 * Whole seconds an order slot waits at this Level before it refills, after a delivery and after a
	 * discard (MUST-04.5, MUST-10.4); createSim converts them to ms once (D7).
	 */
	readonly refillSeconds: {
		readonly delivered: number;
		readonly discarded: number;
	};
}

/** One tier of one facility, as the Level table names it. */
export interface FacilityTier {
	/** A facility's id. */
	readonly facility: string;
	/** From 2: tier 1 comes with the facility. */
	readonly tier: number;
}

/** A store's capacity at the start, and its upgrade steps (MUST-06.4). */
export interface Store {
	readonly capacity: number;
	/**
	 * Each step's price and the capacity after it, rising from `capacity`, bought in order once a
	 * Level unlocks it (#866). Absent in rules versions 1 and 2, which have none (ADR-0006, section 8).
	 */
	readonly upgrades?: readonly { readonly price: number; readonly capacity: number }[];
}

/** The two stores (MUST-06.4): crops go to the silo, every other good to the barn. */
export type StoreId = "silo" | "barn";

/** One step of one store's upgrades, as the Level table names it. */
export interface StorageUpgradeStep {
	readonly store: StoreId;
	/** From 1: the store's first step is 1, and each is bought after the one before. */
	readonly step: number;
}

/** One step of one pen's upgrades, as the Level table names it. */
export interface PenUpgradeStep {
	/** A pen's id. */
	readonly pen: string;
	readonly upgrade: PenUpgrade;
	/** From 1: the pen's first step of this upgrade is 1, and each is bought after the one before. */
	readonly step: number;
}

/** The two upgrades a bought pen can have (MUST-06.3): a larger trough, or one more animal. */
export type PenUpgrade = "trough" | "animals";

/** A facility the farm can buy once a Level unlocks it (MUST-03, MUST-05.6). */
export interface Facility {
	readonly id: string;
	/** Coins that buying it costs. */
	readonly price: number;
	/** Queue slots at tier 1 (MUST-03.5). */
	readonly slots: number;
	/** The tiers it can be upgraded to, tier 2 first, each the next (MUST-06.2; #85). */
	readonly tiers: readonly TierRow[];
	/** What it can make, by recipe id (MUST-03.1). */
	readonly recipes: Readonly<Record<string, Recipe>>;
}

/** A tier a facility can be upgraded to: bought once a Level unlocks it (MUST-06.2). */
export interface TierRow {
	/** Coins that buying it costs. */
	readonly price: number;
	/** Queue slots at this tier, never fewer than the tier below's (MUST-03.5). */
	readonly slots: number;
	/**
	 * A job's time at this tier, per mille of the recipe's `seconds`: whole seconds, rounded down
	 * (D16: integers only). Below 1000, so each tier shortens jobs.
	 */
	readonly timePerMille: number;
}

/** One run of a recipe is a job (`GLOSSARY.md`). */
export interface Recipe {
	/** The lowest facility tier that can make it (MUST-03.1). */
	readonly tier: number;
	/** Taken from storage when a job starts (MUST-03.2), in this order. */
	readonly inputs: readonly GoodCount[];
	/** Waits in the facility once the job finishes, until collected (MUST-03.4). */
	readonly output: GoodCount;
	/** Whole seconds a job takes at tier 1 (MUST-03.3, MUST-10.4); in ms once, per tier (D7). */
	readonly seconds: number;
	/**
	 * The same for the first job a facility ever starts, at any tier, so a new player's first goods
	 * come soon (#1439). Absent before rules version 6, and for a recipe that always takes `seconds`
	 * (ADR-0006, section 8).
	 */
	readonly firstJobSeconds?: number;
	/** XP that collecting a job gives (MUST-05.2). */
	readonly xp: number;
}

/** An amount of one good. */
export interface GoodCount {
	readonly good: string;
	readonly amount: number;
}

/** An animal pen the farm can buy once a Level unlocks it (MUST-02). */
export interface Pen {
	readonly id: string;
	/** Coins that buying it costs. */
	readonly price: number;
	/** The animals it holds, each producing on its own (MUST-02.3); #72 D3 puts more in M6. */
	readonly animals: number;
	/** The good the animals eat, one portion per product (MUST-02.1). */
	readonly feed: string;
	/** Portions the trough holds: 1 at the start (MUST-02.5); a larger trough is an upgrade. */
	readonly troughCapacity: number;
	/** The good each portion becomes (MUST-02.1). */
	readonly product: string;
	/** Whole seconds from eating a portion to producing (MUST-02.3, MUST-10.4); in ms once (D7). */
	readonly seconds: number;
	/** XP each product collected gives (MUST-02.4, 05.2). */
	readonly xp: number;
	/**
	 * Its upgrade steps, each bought once a Level unlocks it, in order (MUST-06.3): the last step is
	 * the pen's maximum. Absent in rules version 1, which has none (ADR-0006, section 8).
	 */
	readonly upgrades?: {
		/** Each step's price and the trough's capacity after it, rising from `troughCapacity`. */
		readonly trough: readonly { readonly price: number; readonly capacity: number }[];
		/** Each step's price: each adds one animal, idle until it eats (MUST-02.3). */
		readonly animals: readonly { readonly price: number }[];
	};
}

/** A good orders may ask for, once a Level unlocks it for orders (MUST-04.2). */
export interface OrderGood {
	readonly good: string;
	/** The fewest and most an order asks for (MUST-04.2's "set quantities"). */
	readonly min: number;
	readonly max: number;
	/** Coins and XP an order pays for each one asked for (MUST-04.2, 05.2). */
	readonly coins: number;
	readonly xp: number;
}

export interface Crop {
	/** Coins that planting costs (MUST-01.1). */
	readonly seedPrice: number;
	/** Whole seconds from planting to ready (MUST-01.2); createSim converts it to ms once (D7). */
	readonly growSeconds: number;
	/**
	 * The same for a crop planted while the farm is at Level 1, so a new player's first harvest comes
	 * at once (#1439). Absent before rules version 5, and for a crop that always takes `growSeconds`
	 * (ADR-0006, section 8).
	 */
	readonly firstLevelGrowSeconds?: number;
	/**
	 * Whether the plots of this crop planted at Level 1 ripen together, a grow time after the last
	 * one planted, so a new player harvests them in one swipe (#1514). Absent before rules version
	 * 8, and for a crop whose plots always keep their own times (ADR-0006, section 8).
	 */
	readonly firstLevelRipensTogether?: boolean;
	readonly baseYield: number;
	/** The chance of the bonus, out of 1000, drawn from the yields stream (MUST-01.4, D16). */
	readonly bonusPerMille: number;
	readonly bonusYield: number;
	/** XP a harvest gives (MUST-01.3). */
	readonly xp: number;
}

/**
 * A rule of the content check (MUST-10.4; ADR-0003, section 17). #89's PR body maps each to its
 * source and to the test that breaks it alone.
 */
export type ContentRule =
	| "safeInteger"
	| "timer"
	| "uniqueIds"
	| "unlockExists"
	| "listedOnce"
	| "listedSomewhere"
	| "tierOrder"
	| "addOnOrder"
	| "tierTime"
	| "tierSpeed"
	| "tierSlots"
	| "tierCount"
	| "tierPrice"
	| "orderSlots"
	| "refillDelays"
	| "orderGoodProduced"
	| "firstOrderCrop"
	| "orderAmounts"
	| "orderXp"
	| "cropYield"
	| "inputProduced"
	| "goodUsed"
	| "sliceRecipes"
	| "penSize"
	| "penGoods"
	| "penUpgradeOrder"
	| "storageSize"
	| "animals"
	| "startBarn"
	| "orderFits"
	| "levelThresholds"
	| "wheatAtLevel1"
	| "plotPriceRises"
	| "plotPriceSafe";

/** One broken rule: `path` names the value (`crops.wheat.growSeconds`), `message` says why. */
export interface ContentFailure {
	readonly rule: ContentRule;
	readonly path: string;
	/** A full sentence naming the path and its value. */
	readonly message: string;
}

/**
 * The content check (MUST-10.4; #89): every rule `content` breaks, in a fixed order, or none.
 * Pure and total over any `Content` value, so it runs on every rules version's content
 * (ADR-0006, "Consequences"); `createSim` doesn't call it (ADR-0003, section 17).
 */
export function checkContent(content: Content): readonly ContentFailure[] {
	return contentChecks.flatMap((check) => check(content));
}

/** Each rule group in turn: the order only sets the order of the failures (ADR-0003, section 17). */
const contentChecks: readonly ((content: Content) => readonly ContentFailure[])[] = [
	checkNumbers,
	checkTimers,
	checkUniqueIds,
	checkUnlocks,
	checkUnlockOrder,
	checkTierTimes,
	checkTiers,
	checkOrderSlots,
	checkRefillDelays,
	checkOrderGoods,
	checkOrderXp,
	checkCrops,
	checkRoutes,
	checkGoodsUsed,
	checkSliceRecipes,
	checkPens,
	checkStartBarn,
	checkOrderFits,
	checkStorageSteps,
	checkThresholds,
	checkWheat,
	checkPlotPrices,
];

/** The M4 slice's content, wheat only for now (#72, D1). */
export const sliceContent = {
	start: { coins: 50, plots: 6 },
	silo: { capacity: 50 },
	barn: { capacity: 50 },
	crops: {
		wheat: {
			seedPrice: 2,
			growSeconds: 120,
			baseYield: 2,
			bonusPerMille: 100,
			bonusYield: 1,
			xp: 1,
		},
	},
	levels: [
		{
			xp: 0,
			coins: 0,
			crops: ["wheat"],
			plots: 0,
			facilities: [],
			pens: [],
			tiers: [],
			addOns: [],
			orderSlots: 3,
			orderGoods: ["wheat"],
			refillSeconds: { delivered: 120, discarded: 300 },
		},
		{
			xp: 10,
			coins: 20,
			crops: [],
			plots: 2,
			facilities: ["feedMill"],
			pens: ["chickenPen"],
			tiers: [],
			addOns: [],
			orderSlots: 1,
			orderGoods: ["chickenFeed", "egg"],
			refillSeconds: { delivered: 120, discarded: 300 },
		},
		{
			xp: 30,
			coins: 30,
			crops: [],
			plots: 2,
			facilities: ["bakery"],
			pens: [],
			tiers: [{ facility: "feedMill", tier: 2 }],
			addOns: [],
			orderSlots: 1,
			orderGoods: ["bread"],
			refillSeconds: { delivered: 90, discarded: 240 },
		},
		{
			xp: 60,
			coins: 40,
			crops: [],
			plots: 2,
			facilities: [],
			pens: [],
			tiers: [{ facility: "bakery", tier: 2 }],
			addOns: ["collector"],
			orderSlots: 1,
			orderGoods: [],
			refillSeconds: { delivered: 90, discarded: 240 },
		},
		{
			xp: 100,
			coins: 50,
			crops: [],
			plots: 2,
			facilities: [],
			pens: [],
			tiers: [
				{ facility: "feedMill", tier: 3 },
				{ facility: "bakery", tier: 3 },
			],
			addOns: ["loop"],
			orderSlots: 1,
			orderGoods: [],
			refillSeconds: { delivered: 60, discarded: 180 },
		},
	],
	plotPrice: { first: 20, growthPerMille: 1500 },
	facilities: [
		{
			id: "feedMill",
			price: 30,
			slots: 2,
			tiers: [
				{ price: 60, slots: 3, timePerMille: 800 },
				{ price: 120, slots: 3, timePerMille: 600 },
			],
			recipes: {
				chickenFeed: {
					tier: 1,
					inputs: [{ good: "wheat", amount: 2 }],
					output: { good: "chickenFeed", amount: 2 },
					seconds: 60,
					xp: 1,
				},
			},
		},
		{
			id: "bakery",
			price: 50,
			slots: 2,
			tiers: [
				{ price: 100, slots: 3, timePerMille: 800 },
				{ price: 200, slots: 3, timePerMille: 600 },
			],
			recipes: {
				bread: {
					tier: 1,
					inputs: [{ good: "wheat", amount: 3 }],
					output: { good: "bread", amount: 1 },
					seconds: 300,
					xp: 2,
				},
				cookies: {
					tier: 2,
					inputs: [
						{ good: "wheat", amount: 2 },
						{ good: "egg", amount: 2 },
					],
					output: { good: "cookies", amount: 1 },
					seconds: 500,
					xp: 5,
				},
			},
		},
	],
	pens: [
		{
			id: "chickenPen",
			price: 30,
			animals: 3,
			feed: "chickenFeed",
			troughCapacity: 1,
			product: "egg",
			seconds: 180,
			xp: 1,
		},
	],
	addOns: { loop: { price: 80 }, collector: { price: 60 } },
	orderGoods: [
		{ good: "wheat", min: 2, max: 6, coins: 3, xp: 1 },
		{ good: "chickenFeed", min: 2, max: 4, coins: 4, xp: 1 },
		{ good: "egg", min: 1, max: 3, coins: 8, xp: 2 },
		{ good: "bread", min: 1, max: 2, coins: 15, xp: 4 },
	],
} as const satisfies Content;

const [level1, level2, level3, level4, level5] = sliceContent.levels;
const [feedMill, ...facilitiesAfterFeedMill] = sliceContent.facilities;
const [chickenPen] = sliceContent.pens;

/**
 * Rules version 2's content (ADR-0006, section 2): version 1's (`sliceContent`, frozen since
 * playtest 1 persists farms, #856) with M6's additions. Released before a staging farm acted under
 * it (#926), so it is frozen too: a tuning adds a new version. Corn and cow feed (#857, the
 * factory's proposal for the admin): corn unlocks at Level 3 with feed mill tier 2, so cow feed's
 * input is producible when the recipe is (R14). Cows and the dairy's cream (#859, the same): both
 * unlock at Level 4, after cow feed, so the cow pen's feed and cream's milk are producible when
 * they are (R14). Butter at dairy tier 2 and cheese at tier 3 (#860, the same): both tiers unlock at
 * Level 5, the Level table's last, after the dairy. The chicken pen's upgrades (#862, the same):
 * trough steps at Levels 3 and 5, animal steps at Levels 4 and 5.
 */
export const v2Content = {
	...sliceContent,
	crops: {
		...sliceContent.crops,
		corn: {
			seedPrice: 4,
			growSeconds: 300,
			baseYield: 2,
			bonusPerMille: 100,
			bonusYield: 1,
			xp: 2,
		},
	},
	levels: [
		level1,
		level2,
		{
			...level3,
			crops: ["corn"],
			orderGoods: [...level3.orderGoods, "corn", "cowFeed"],
			penUpgrades: [{ pen: "chickenPen", upgrade: "trough", step: 1 }],
		},
		{
			...level4,
			facilities: [...level4.facilities, "dairy"],
			pens: [...level4.pens, "cowPen"],
			orderGoods: [...level4.orderGoods, "milk", "cream"],
			penUpgrades: [{ pen: "chickenPen", upgrade: "animals", step: 1 }],
		},
		{
			...level5,
			tiers: [...level5.tiers, { facility: "dairy", tier: 2 }, { facility: "dairy", tier: 3 }],
			orderGoods: [...level5.orderGoods, "butter", "cheese"],
			penUpgrades: [
				{ pen: "chickenPen", upgrade: "trough", step: 2 },
				{ pen: "chickenPen", upgrade: "animals", step: 2 },
			],
		},
	],
	facilities: [
		{
			...feedMill,
			recipes: {
				...feedMill.recipes,
				cowFeed: {
					tier: 2,
					inputs: [{ good: "corn", amount: 2 }],
					output: { good: "cowFeed", amount: 2 },
					seconds: 120,
					xp: 2,
				},
			},
		},
		...facilitiesAfterFeedMill,
		{
			id: "dairy",
			price: 80,
			slots: 2,
			tiers: [
				{ price: 160, slots: 3, timePerMille: 800 },
				{ price: 320, slots: 3, timePerMille: 600 },
			],
			recipes: {
				cream: {
					tier: 1,
					inputs: [{ good: "milk", amount: 2 }],
					output: { good: "cream", amount: 1 },
					seconds: 180,
					xp: 3,
				},
				butter: {
					tier: 2,
					inputs: [{ good: "cream", amount: 2 }],
					output: { good: "butter", amount: 1 },
					seconds: 240,
					xp: 5,
				},
				cheese: {
					tier: 3,
					inputs: [{ good: "milk", amount: 3 }],
					output: { good: "cheese", amount: 1 },
					seconds: 600,
					xp: 7,
				},
			},
		},
	],
	pens: [
		{
			...chickenPen,
			upgrades: {
				trough: [
					{ price: 40, capacity: 2 },
					{ price: 80, capacity: 3 },
				],
				animals: [{ price: 50 }, { price: 100 }],
			},
		},
		{
			id: "cowPen",
			price: 80,
			animals: 2,
			feed: "cowFeed",
			troughCapacity: 1,
			product: "milk",
			seconds: 300,
			xp: 2,
		},
	],
	orderGoods: [
		...sliceContent.orderGoods,
		{ good: "corn", min: 2, max: 5, coins: 6, xp: 1 },
		{ good: "cowFeed", min: 2, max: 4, coins: 9, xp: 1 },
		{ good: "milk", min: 1, max: 3, coins: 12, xp: 2 },
		{ good: "cream", min: 1, max: 2, coins: 25, xp: 4 },
		{ good: "butter", min: 1, max: 2, coins: 55, xp: 7 },
		{ good: "cheese", min: 1, max: 2, coins: 45, xp: 8 },
	],
} as const satisfies Content;

const [v2Level1, v2Level2, v2Level3, v2Level4, v2Level5] = v2Content.levels;
const storageSteps = [
	{ price: 60, capacity: 75 },
	{ price: 150, capacity: 100 },
] as const;
const [v2FeedMill, v2Bakery, v2Dairy] = v2Content.facilities;

/**
 * Rules version 3's content (ADR-0006, section 2): version 2's (`v2Content`, frozen since #926) with
 * strawberries, strawberry cake and the order slots added. Staging farms have played it, so it is
 * frozen too (#1191): a tuning adds a new version. Strawberries and strawberry cake (#861, the
 * factory's proposal for the admin): strawberries unlock at Level 4, so they grow before bakery
 * tier 3 makes the cake at Level 5 (R14), and the cake takes a crop, an animal good and a dairy
 * good (MUST-03.6). Levels 4 and 5 give two order slots each, so the board reaches MUST-04.1's 9.
 * Storage upgrades (#866, the same): each store to 75 and then 100, the barn at Levels 2 and 4,
 * when the pens and the dairy fill it, the silo at Levels 3 and 5, with corn and strawberries.
 */
export const v3Content = {
	...v2Content,
	crops: {
		...v2Content.crops,
		strawberries: {
			seedPrice: 6,
			growSeconds: 600,
			baseYield: 2,
			bonusPerMille: 100,
			bonusYield: 1,
			xp: 3,
		},
	},
	silo: { ...v2Content.silo, upgrades: storageSteps },
	barn: { ...v2Content.barn, upgrades: storageSteps },
	levels: [
		v2Level1,
		{ ...v2Level2, storageUpgrades: [{ store: "barn", step: 1 }] },
		{ ...v2Level3, storageUpgrades: [{ store: "silo", step: 1 }] },
		{
			...v2Level4,
			crops: ["strawberries"],
			orderSlots: 2,
			storageUpgrades: [{ store: "barn", step: 2 }],
		},
		{ ...v2Level5, orderSlots: 2, storageUpgrades: [{ store: "silo", step: 2 }] },
	],
	facilities: [
		v2FeedMill,
		{
			...v2Bakery,
			recipes: {
				...v2Bakery.recipes,
				strawberryCake: {
					tier: 3,
					inputs: [
						{ good: "strawberries", amount: 3 },
						{ good: "egg", amount: 2 },
						{ good: "cream", amount: 1 },
					],
					output: { good: "strawberryCake", amount: 1 },
					seconds: 900,
					xp: 10,
				},
			},
		},
		v2Dairy,
	],
} as const satisfies Content;

/**
 * Rules version 4's content (#1144): version 3's with the add-on switches on, so each bought add-on
 * switches on and off and the Loop loops the recipe the player picks (ADR-0006, section 8: a
 * behaviour change ships as a new version whose content switches it on). Staging farms have played
 * it, so it is frozen too (#1191): a tuning adds a new version.
 */
export const v4Content = { ...v3Content, addOnSwitches: true } as const satisfies Content;

/**
 * Rules version 5's content (#1439): version 4's, with wheat that grows in 12 seconds at Level 1
 * (admin, 22 Dec 2026). One round of the six start plots and its orders reaches Level 2, so a new
 * player's only long wait is gone, and XP never falls, so the quick wheat doesn't come back. Frozen
 * before the testers' farms play it (admin, 23 Dec 2026): a tuning adds a new version.
 */
export const v5Content = {
	...v4Content,
	crops: {
		...v4Content.crops,
		wheat: { ...v4Content.crops.wheat, firstLevelGrowSeconds: 12 },
	},
} as const satisfies Content;

const [v5FeedMill, ...v5OtherFacilities] = v5Content.facilities;

/**
 * Rules version 6's content (#1439): version 5's, with a feed mill whose first chicken feed takes 15
 * seconds (admin, 22 Dec 2026), so the onboarding hints reach the first feeding without a wait.
 * Frozen with version 5 (admin, 23 Dec 2026): a tuning adds a new version.
 */
export const v6Content = {
	...v5Content,
	facilities: [
		{
			...v5FeedMill,
			recipes: {
				...v5FeedMill.recipes,
				chickenFeed: { ...v5FeedMill.recipes.chickenFeed, firstJobSeconds: 15 },
			},
		},
		...v5OtherFacilities,
	],
} as const satisfies Content;

const [v6ChickenPen, v6CowPen] = v6Content.pens;
const [v6Level1, v6Level2, v6Level3, v6Level4, v6Level5] = v6Content.levels;

/**
 * Rules version 7's content (#1502): version 6's, with upgrade steps for the cow pen (admin, 24 Dec
 * 2026), which had none, so its panel said "Maxed" from the start. Its prices follow the chicken
 * pen's, by what each pen costs. One more cow, since the map has room for three; with both trough
 * steps a pen fed once makes twice the milk, as the chicken pen's steps double its eggs. Frozen
 * before a farm plays it: the next tuning adds version 8.
 */
export const v7Content = {
	...v6Content,
	pens: [
		v6ChickenPen,
		{
			...v6CowPen,
			upgrades: {
				trough: [
					{ price: 100, capacity: 2 },
					{ price: 200, capacity: 3 },
				],
				animals: [{ price: 130 }],
			},
		},
	],
	levels: [
		v6Level1,
		v6Level2,
		v6Level3,
		{
			...v6Level4,
			penUpgrades: [...v6Level4.penUpgrades, { pen: "cowPen", upgrade: "trough", step: 1 }],
		},
		{
			...v6Level5,
			penUpgrades: [
				...v6Level5.penUpgrades,
				{ pen: "cowPen", upgrade: "trough", step: 2 },
				{ pen: "cowPen", upgrade: "animals", step: 1 },
			],
		},
	],
} as const satisfies Content;

/**
 * Rules version 8's content (#1514): version 7's, with the quick wheat of Level 1 ripening together
 * (admin, 26 Dec 2026), so a new player's first harvest is one swipe over the whole field. Frozen
 * before a farm plays it: the next tuning adds version 9.
 */
export const v8Content = {
	...v7Content,
	crops: {
		...v7Content.crops,
		wheat: { ...v7Content.crops.wheat, firstLevelRipensTogether: true },
	},
} as const satisfies Content;

const [v8Level1, v8Level2, ...v8LaterLevels] = v8Content.levels;

/**
 * Rules version 9's content (#1526): version 8's, with Level 2 at 8 XP in place of 10 (admin, 27 Dec
 * 2026). The first harvest of the six start plots gives 6 XP and the smallest wheat order 2, so
 * whichever order a new player delivers first reaches Level 2. Frozen before a farm plays it: the
 * next tuning adds version 10.
 */
export const v9Content = {
	...v8Content,
	levels: [v8Level1, { ...v8Level2, xp: 8 }, ...v8LaterLevels],
} as const satisfies Content;

const [v9ChickenPen, v9CowPen] = v9Content.pens;
const [chickenTrough1, chickenTrough2] = v9ChickenPen.upgrades.trough;
const [cowTrough1, cowTrough2] = v9CowPen.upgrades.trough;

/**
 * Rules version 10's content (#1527): version 9's, with larger trough steps (admin, 27 Dec 2026). A
 * trough of 2 or 3 left some of a full pen hungry after every round, so the player came back as
 * often as before. Now the first step stores a meal for every animal a full pen has, 5 chickens or 3
 * cows, and the second two meals. Prices and Levels stay. Frozen before a farm plays it: the next
 * tuning adds version 11.
 */
export const v10Content = {
	...v9Content,
	pens: [
		{
			...v9ChickenPen,
			upgrades: {
				...v9ChickenPen.upgrades,
				trough: [
					{ ...chickenTrough1, capacity: 5 },
					{ ...chickenTrough2, capacity: 10 },
				],
			},
		},
		{
			...v9CowPen,
			upgrades: {
				...v9CowPen.upgrades,
				trough: [
					{ ...cowTrough1, capacity: 3 },
					{ ...cowTrough2, capacity: 6 },
				],
			},
		},
	],
} as const satisfies Content;

/** A Level that unlocks nothing: each row of version 11's table names only what it adds. */
const noUnlocks = {
	crops: [],
	plots: 0,
	facilities: [],
	pens: [],
	addOns: [],
	tiers: [],
	orderSlots: 0,
	orderGoods: [],
	penUpgrades: [],
	storageUpgrades: [],
} as const;
const [v10Level1, , v10Level3, , v10Level5] = v10Content.levels;
const { refillSeconds: firstRefills } = v10Level1;
const { refillSeconds: middleRefills } = v10Level3;
const { refillSeconds: lastRefills } = v10Level5;

/**
 * Rules version 11's content (#1533): version 10's, with 15 Levels in place of 5 (admin, 27 Dec
 * 2026), so each brings one or two things and a player has something to build towards for about two
 * hours in place of one. Every unlock of version 10 keeps its price and moves to a Level of its own,
 * and orders ask for cookies and strawberry cake too. No Level unlocks a plot, since the game has no
 * way to buy one yet. Frozen before a farm plays it: the next tuning adds version 12.
 */
export const v11Content = {
	...v10Content,
	levels: [
		{
			...noUnlocks,
			xp: 0,
			coins: 0,
			crops: ["wheat"],
			orderSlots: 3,
			orderGoods: ["wheat"],
			refillSeconds: firstRefills,
		},
		{
			...noUnlocks,
			xp: 8,
			coins: 20,
			facilities: ["feedMill"],
			pens: ["chickenPen"],
			orderSlots: 1,
			orderGoods: ["chickenFeed", "egg"],
			refillSeconds: firstRefills,
		},
		{
			...noUnlocks,
			xp: 30,
			coins: 30,
			facilities: ["bakery"],
			orderSlots: 1,
			orderGoods: ["bread"],
			refillSeconds: middleRefills,
		},
		{
			...noUnlocks,
			xp: 50,
			coins: 30,
			crops: ["corn"],
			penUpgrades: [{ pen: "chickenPen", upgrade: "trough", step: 1 }],
			orderGoods: ["corn"],
			refillSeconds: middleRefills,
		},
		{
			...noUnlocks,
			xp: 75,
			coins: 40,
			tiers: [{ facility: "feedMill", tier: 2 }],
			storageUpgrades: [{ store: "barn", step: 1 }],
			orderSlots: 1,
			orderGoods: ["cowFeed"],
			refillSeconds: middleRefills,
		},
		{
			...noUnlocks,
			xp: 105,
			coins: 40,
			addOns: ["collector"],
			penUpgrades: [{ pen: "chickenPen", upgrade: "animals", step: 1 }],
			refillSeconds: middleRefills,
		},
		{
			...noUnlocks,
			xp: 145,
			coins: 50,
			pens: ["cowPen"],
			orderGoods: ["milk"],
			refillSeconds: middleRefills,
		},
		{
			...noUnlocks,
			xp: 200,
			coins: 50,
			tiers: [{ facility: "bakery", tier: 2 }],
			storageUpgrades: [{ store: "silo", step: 1 }],
			orderGoods: ["cookies"],
			refillSeconds: middleRefills,
		},
		{
			...noUnlocks,
			xp: 270,
			coins: 60,
			facilities: ["dairy"],
			penUpgrades: [{ pen: "cowPen", upgrade: "trough", step: 1 }],
			orderSlots: 1,
			orderGoods: ["cream"],
			refillSeconds: lastRefills,
		},
		{
			...noUnlocks,
			xp: 380,
			coins: 70,
			addOns: ["loop"],
			penUpgrades: [{ pen: "chickenPen", upgrade: "trough", step: 2 }],
			refillSeconds: lastRefills,
		},
		{
			...noUnlocks,
			xp: 520,
			coins: 80,
			crops: ["strawberries"],
			storageUpgrades: [{ store: "barn", step: 2 }],
			orderSlots: 1,
			refillSeconds: lastRefills,
		},
		{
			...noUnlocks,
			xp: 700,
			coins: 90,
			tiers: [{ facility: "bakery", tier: 3 }],
			penUpgrades: [{ pen: "chickenPen", upgrade: "animals", step: 2 }],
			orderGoods: ["strawberryCake"],
			refillSeconds: lastRefills,
		},
		{
			...noUnlocks,
			xp: 950,
			coins: 100,
			tiers: [{ facility: "dairy", tier: 2 }],
			storageUpgrades: [{ store: "silo", step: 2 }],
			orderGoods: ["butter"],
			refillSeconds: lastRefills,
		},
		{
			...noUnlocks,
			xp: 1300,
			coins: 120,
			tiers: [{ facility: "feedMill", tier: 3 }],
			penUpgrades: [{ pen: "cowPen", upgrade: "animals", step: 1 }],
			orderSlots: 1,
			refillSeconds: lastRefills,
		},
		{
			...noUnlocks,
			xp: 1700,
			coins: 150,
			tiers: [{ facility: "dairy", tier: 3 }],
			penUpgrades: [{ pen: "cowPen", upgrade: "trough", step: 2 }],
			orderGoods: ["cheese"],
			refillSeconds: lastRefills,
		},
	],
	orderGoods: [
		...v10Content.orderGoods,
		{ good: "cookies", min: 1, max: 2, coins: 32, xp: 7 },
		{ good: "strawberryCake", min: 1, max: 1, coins: 90, xp: 14 },
	],
} as const satisfies Content;

const [v11ChickenPen, v11CowPen] = v11Content.pens;
const [
	v11Level1,
	v11Level2,
	v11Level3,
	v11Level4,
	v11Level5,
	v11Level6,
	v11Level7,
	v11Level8,
	v11Level9,
	v11Level10,
	v11Level11,
	v11Level12,
	v11Level13,
	v11Level14,
	...v11LastLevels
] = v11Content.levels;

/**
 * Rules version 12's content (#1553): version 11's, with one cow in a new cow pen in place of two
 * (admin, 28 Dec 2026), so the pen, and then the dairy, get some use before the next cow. The second
 * cow is now the pen's first animal step, at Level 10, and the third its second step, at the Level
 * and price it had. A pen still holds three cows. Frozen before a farm plays it: the next tuning adds
 * version 13.
 */
export const v12Content = {
	...v11Content,
	pens: [
		v11ChickenPen,
		{
			...v11CowPen,
			animals: 1,
			upgrades: {
				...v11CowPen.upgrades,
				animals: [{ price: 100 }, ...v11CowPen.upgrades.animals],
			},
		},
	],
	levels: [
		v11Level1,
		v11Level2,
		v11Level3,
		v11Level4,
		v11Level5,
		v11Level6,
		v11Level7,
		v11Level8,
		v11Level9,
		{
			...v11Level10,
			penUpgrades: [...v11Level10.penUpgrades, { pen: "cowPen", upgrade: "animals", step: 1 }],
		},
		v11Level11,
		v11Level12,
		v11Level13,
		{ ...v11Level14, penUpgrades: [{ pen: "cowPen", upgrade: "animals", step: 2 }] },
		...v11LastLevels,
	],
} as const satisfies Content;

/**
 * Rules version 13's content (#1566): version 12's, with collecting from a pen taking what the barn
 * has room for (admin, 28 Dec 2026). A pen fed often enough held more than the largest barn, and
 * could then never be emptied. Frozen before a farm plays it: the next tuning adds version 14.
 */
export const v13Content = { ...v12Content, pensCollectWhatFits: true } as const satisfies Content;

/**
 * The current rules version (ADR-0006, "The client"): the registry's highest version, whose content
 * is `currentContent`. The client reads both from the package entry, since the registry is
 * server-only; the registry's tests hold them equal to its highest version's (#667).
 */
export const currentRulesVersion = 13;

/** The current rules version's content: the rules the client predicts with and shows. */
export const currentContent = v13Content;
