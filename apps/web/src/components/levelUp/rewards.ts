import { currentContent, type LevelRow } from "@sunny-pastures/sim";

import { capitalise, joinWords, nameAddOn, nameFacilityOrPen, nameGood } from "@/components/words";

// What reaching a Level gives, as the level-up dialog says it (#607; MUST-05.4): its row of the
// Level table read into sentences, with the names from `words` (#1015).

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

function describeLevel(level: number, row: LevelRow): LevelReward {
	const unlocks = [
		...row.crops.map((crop) => `${capitalise(nameGood(crop, 2))}, unlocked to plant`),
		...row.facilities.map((id) => `${nameFacilityOrPen(id)}, unlocked to buy`),
		...row.pens.map((id) => `${nameFacilityOrPen(id)}, unlocked to buy`),
		...row.tiers.map(
			({ facility, tier }) =>
				`${nameFacilityOrPen(facility)} tier ${String(tier)}, unlocked to buy`,
		),
		...row.addOns.map((addOn) => `The ${nameAddOn(addOn)} add-on, unlocked to buy`),
		...countMore(row.plots, "plot", "to buy"),
		...countMore(row.orderSlots, "order slot", "on the order board"),
	];
	if (row.orderGoods.length > 0) {
		const goods = joinWords(row.orderGoods.map((good) => nameGood(good, 2)));
		unlocks.push(`Orders may now ask for ${goods}`);
	}

	return { level, coins: row.coins, unlocks };
}

/** "2 more plots to buy"; nothing for 0. */
function countMore(count: number, noun: string, rest: string): readonly string[] {
	if (count === 0) return [];

	return [`${String(count)} more ${noun}${count === 1 ? "" : "s"} ${rest}`];
}
