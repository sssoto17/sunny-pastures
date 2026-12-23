import { currentContent } from "@sunny-pastures/sim";

import { readLevelUnlocks, type Unlock } from "@/client/unlocks";
import {
	capitalise,
	joinWords,
	nameAddOn,
	nameFacilityOrPen,
	nameGood,
	nameStore,
	phrasePenUpgrade,
} from "@/components/words";

// What reaching a Level gives, as the level-up dialog says it (#607; MUST-05.4): its unlocks
// (`client/unlocks`, #1425) in sentences, with the names from `words` (#1015).

/** One Level reached: its level-up coins and what it unlocks, one line each. */
export interface LevelReward {
	readonly level: number;
	readonly coins: number;
	readonly unlocks: readonly string[];
}

/** The rewards of Levels `from` through `to`, in order; empty when `to` is below `from`. */
export function listRewards(from: number, to: number): readonly LevelReward[] {
	return currentContent.levels.flatMap((_, i) => {
		const reached = i + 1 >= from && i + 1 <= to ? readLevelUnlocks(i + 1) : null;
		return reached === null ? [] : [{ ...reached, unlocks: reached.unlocks.map(phraseUnlock) }];
	});
}

function phraseUnlock(unlock: Unlock): string {
	switch (unlock.kind) {
		case "crop":
			return `${capitalise(nameGood(unlock.id, 2))}, unlocked to plant`;
		case "facility":
		case "pen":
			return `${nameFacilityOrPen(unlock.id)}, unlocked to buy`;
		case "tier":
			return `${nameFacilityOrPen(unlock.facility)} tier ${String(unlock.tier)}, unlocked to buy`;
		case "addOn":
			return `The ${nameAddOn(unlock.id)} add-on, unlocked to buy`;
		case "penUpgrade":
			return `${nameFacilityOrPen(unlock.pen)}: ${phrasePenUpgrade(unlock.pen, unlock.upgrade).toLowerCase()}, unlocked to buy`;
		case "storageUpgrade":
			return `${nameStore(unlock.store)} upgrade ${String(unlock.step)}, unlocked to buy`;
		case "plots":
			return `${countMore(unlock.count, "plot")} to buy`;
		case "orderSlots":
			return `${countMore(unlock.count, "order slot")} on the order board`;
		case "orderGoods":
			return `Orders may now ask for ${joinWords(unlock.goods.map((good) => nameGood(good, 2)))}`;
	}
}

/** "2 more plots", "1 more order slot". */
function countMore(count: number, noun: string): string {
	return `${String(count)} more ${noun}${count === 1 ? "" : "s"}`;
}
