import { capacityOf, currentContent, levelOf, type FarmState } from "@sunny-pastures/sim";

import { shareEqual } from "./share";

/** What the store derives from a predicted farm, each part kept identical while it is equal. */
export interface FarmView {
	readonly predicted: FarmState;
	readonly storage: FarmStorage;
	readonly levelProgress: LevelProgress;
}

export interface LevelProgress {
	/** From 1 (MUST-05.3). */
	readonly level: number;
	readonly xp: number;
	/** The XP that reached this Level. */
	readonly levelXp: number;
	/** The XP that reaches the next Level; null at the top Level. */
	readonly nextLevelXp: number | null;
}

export interface FarmStorage {
	readonly silo: StoredGoods;
	readonly barn: StoredGoods;
}

interface StoredGoods {
	/** Goods by good id; a good has a key only while it has some. */
	readonly goods: Readonly<Record<string, number>>;
	/** The goods held, in all: what counts against `capacity` (MUST-06.4). */
	readonly used: number;
	readonly capacity: number;
}

/**
 * `next` as the predicted farm, with every slice equal to `previous`'s prediction kept as it was,
 * and the values derived from it, kept the same way: a tick that changes no slice leaves every
 * selector's result the same object (#1002, decision 3).
 */
export function deriveView(
	previous: { readonly [K in keyof FarmView]: FarmView[K] | null },
	next: FarmState,
): FarmView {
	const predicted = shareEqual(previous.predicted, next);
	return {
		predicted,
		storage: shareEqual(previous.storage, deriveStorage(predicted)),
		levelProgress: shareEqual(previous.levelProgress, deriveLevelProgress(predicted.xp)),
	};
}

function deriveLevelProgress(xp: number): LevelProgress {
	const level = levelOf(xp, currentContent);
	return {
		level,
		xp,
		levelXp: currentContent.levels[level - 1]?.xp ?? 0,
		nextLevelXp: currentContent.levels[level]?.xp ?? null,
	};
}

/** Each store's capacity is the farm's once an upgrade is bought, the content's until then (#866). */
function deriveStorage(farm: FarmState): FarmStorage {
	const derive = (id: "silo" | "barn") => ({
		goods: farm[id],
		used: countGoods(farm[id]),
		capacity: capacityOf(farm, id, currentContent[id]),
	});
	return { silo: derive("silo"), barn: derive("barn") };
}

function countGoods(goods: Readonly<Record<string, number>>): number {
	return Object.values(goods).reduce((sum, count) => sum + count, 0);
}
