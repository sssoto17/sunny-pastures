import { currentContent, type LevelRow } from "@sunny-pastures/sim";

/**
 * The Level whose row of the Level table first lists an unlock, from 1, or null when no row lists
 * it (MUST-05.3, 05.5, 05.6). The lot sale and the facility dialog's tier both show it (#941).
 */
export function findUnlockLevel(isListed: (row: LevelRow) => boolean): number | null {
	const { levels }: { levels: readonly LevelRow[] } = currentContent;
	const index = levels.findIndex(isListed);
	return index === -1 ? null : index + 1;
}
