import { currentContent, type AddOn, type LevelRow } from "@sunny-pastures/sim";

// What reaching a Level gives, as the level-up dialog says it (#607; MUST-05.4): its row of the
// Level table read into sentences. Content holds ids only, so the names are copy and live with the
// screen, as the HUD's and the order board's do (GLOSSARY.md, "Goods", "Facility").

/** One Level reached: its level-up coins and what it unlocks, one line each. */
export interface LevelReward {
	readonly level: number;
	readonly coins: number;
	readonly unlocks: readonly string[];
}

/** The rewards of Levels `from` through `to`, in order; empty when `to` is below `from`. */
export function listRewards(from: number, to: number): readonly LevelReward[] {
	return currentContent.levels.flatMap((row, i) => {
		const level = i + 1;
		return level >= from && level <= to ? [describeLevel(level, row)] : [];
	});
}

const addOnNames = {
	loop: "Loop",
	collector: "Collector",
} as const satisfies Record<AddOn, string>;

/** The current content's facilities and pens (`currentContent`), by id. */
const buildingNames = {
	feedMill: "Feed mill",
	bakery: "Bakery",
	dairy: "Dairy",
	chickenPen: "Chicken pen",
	cowPen: "Cow pen",
} as const satisfies Record<string, string>;

/** The current content's goods (`currentContent`) as a list names them, in lower case. */
const goodNames = {
	wheat: "wheat",
	corn: "corn",
	strawberries: "strawberries",
	chickenFeed: "chicken feed",
	cowFeed: "cow feed",
	egg: "eggs",
	milk: "milk",
	bread: "bread",
	cookies: "cookies",
	cream: "cream",
	butter: "butter",
	cheese: "cheese",
	strawberryCake: "strawberry cake",
} as const satisfies Record<string, string>;

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

function describeLevel(level: number, row: LevelRow): LevelReward {
	const unlocks = [
		...row.crops.map((crop) => `${capitalise(nameGood(crop))}, unlocked to plant`),
		...row.facilities.map((id) => `${nameBuilding(id)}, unlocked to buy`),
		...row.pens.map((id) => `${nameBuilding(id)}, unlocked to buy`),
		...row.tiers.map(
			({ facility, tier }) => `${nameBuilding(facility)} tier ${String(tier)}, unlocked to buy`,
		),
		...row.addOns.map((addOn) => `The ${addOnNames[addOn]} add-on, unlocked to buy`),
		...countMore(row.plots, "plot", "to buy"),
		...countMore(row.orderSlots, "order slot", "on the order board"),
	];
	if (row.orderGoods.length > 0) {
		const goods = listFormat.format(row.orderGoods.map((good) => nameGood(good)));
		unlocks.push(`Orders may now ask for ${goods}`);
	}

	return { level, coins: row.coins, unlocks };
}

/** A facility's or pen's name; an id with no name reads as itself, so new content still shows. */
function nameBuilding(id: string): string {
	return findName(buildingNames, id);
}

/** A good's name in a list; an id with no name reads as itself. */
function nameGood(id: string): string {
	return findName(goodNames, id);
}

function findName(names: Readonly<Record<string, string>>, id: string): string {
	return Object.hasOwn(names, id) ? (names[id] ?? id) : id;
}

/** "2 more plots to buy"; nothing for 0. */
function countMore(count: number, noun: string, rest: string): readonly string[] {
	if (count === 0) return [];

	return [`${String(count)} more ${noun}${count === 1 ? "" : "s"} ${rest}`];
}

function capitalise(words: string): string {
	return words.charAt(0).toUpperCase() + words.slice(1);
}
