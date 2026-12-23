import { currentContent } from "@sunny-pastures/sim";

import { readLevelUnlocks } from "@/client/unlocks";
import { phraseUnlock, type UnlockWords } from "@/components/words/unlocks";

// What reaching a Level gives, as the level-up dialog says it (#607; MUST-05.4): its unlocks
// (`client/unlocks`, #1425) with their words (`words/unlocks`, #1486).

/** One Level reached: its level-up coins and what it unlocks. */
export interface LevelReward {
	readonly level: number;
	readonly coins: number;
	readonly unlocks: readonly UnlockWords[];
}

/** The rewards of Levels `from` through `to`, in order; empty when `to` is below `from`. */
export function listRewards(from: number, to: number): readonly LevelReward[] {
	return currentContent.levels.flatMap((_, i) => {
		const level = i + 1;
		const reached = level >= from && level <= to ? readLevelUnlocks(level) : null;
		if (reached === null) return [];

		return [{ ...reached, unlocks: reached.unlocks.map(phraseUnlock) }];
	});
}
