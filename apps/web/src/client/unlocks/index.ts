import {
	currentContent,
	findNextStorageUpgrade,
	findNextUpgrade,
	type Facility,
	type FacilityTier,
	type FarmState,
	type LevelRow,
	type Pen,
	type PenUpgradeStep,
	type Recipe,
} from "@sunny-pastures/sim";

/**
 * One thing a Level unlocks, one variant per kind the Level table lists (#1425; MUST-05.3, 05.5):
 * what the level-up dialog and the XP card read, so neither walks a `LevelRow` by hand.
 * Pattern: a discriminated union built from a table with a reader per field of the row; a field with
 * no reader, or a kind a reader's switch leaves out, fails the type check. Rejected: a list of
 * sentences, which the XP card, which counts and pictures them, couldn't read.
 */
export type Unlock =
	| { readonly kind: "crop"; readonly id: string }
	| { readonly kind: "facility"; readonly id: string }
	| { readonly kind: "pen"; readonly id: string }
	| ({ readonly kind: "tier" } & FacilityTier)
	| { readonly kind: "addOn"; readonly id: LevelRow["addOns"][number] }
	| ({ readonly kind: "penUpgrade" } & PenUpgradeStep)
	| ({ readonly kind: "storageUpgrade" } & NonNullable<LevelRow["storageUpgrades"]>[number])
	| { readonly kind: "plots"; readonly count: number }
	| { readonly kind: "orderSlots"; readonly count: number }
	| { readonly kind: "orderGoods"; readonly goods: readonly string[] };

/** A Level with its level-up coins (MUST-05.4) and everything it unlocks, in the table's order. */
export interface LevelUnlocks {
	readonly level: number;
	readonly coins: number;
	readonly unlocks: readonly Unlock[];
}

/**
 * What reaching Level `level` brings, without the upgrade steps in `owned`
 * (`listOwnedSteps`); null past the top Level.
 */
export function readLevelUnlocks(
	level: number,
	owned: readonly string[] = [],
): LevelUnlocks | null {
	const { levels }: { levels: readonly LevelRow[] } = currentContent;
	const row = levels[level - 1];
	if (row === undefined) return null;

	const unlocks = Object.values(readers)
		.flatMap((read) => read(row))
		.filter((unlock) => !owned.includes(nameStep(unlock) ?? ""));
	return { level, coins: row.coins, unlocks };
}

/**
 * The pen and storage upgrade steps `farm` already has, as `nameStep` names them. A farm from an
 * older rules version can have one whose Level is still ahead: its cow pen came with two cows, or
 * the step was sold at a lower Level then (#1566). Strings, so a shallow compare holds the list
 * across clock ticks.
 */
export function listOwnedSteps(farm: FarmState | null): readonly string[] {
	if (farm === null) return [];

	const { pens }: { pens: readonly Pen[] } = currentContent;
	const penSteps = pens.flatMap((pen, i) => {
		const owned = farm.pens[i] ?? null;
		if (owned === null) return [];

		return (["trough", "animals"] as const).flatMap((upgrade) => {
			const next = findNextUpgrade(pen, owned, upgrade)?.step ?? Infinity;
			return (pen.upgrades?.[upgrade] ?? []).flatMap((_step, j) =>
				j + 1 < next ? [`${pen.id} ${upgrade} ${String(j + 1)}`] : [],
			);
		});
	});
	const storageSteps = (["silo", "barn"] as const).flatMap((id) => {
		const next = findNextStorageUpgrade(farm, id, currentContent[id])?.step ?? Infinity;
		return currentContent[id].upgrades.flatMap((_step, j) =>
			j + 1 < next ? [`${id} ${String(j + 1)}`] : [],
		);
	});
	return [...penSteps, ...storageSteps];
}

/** An upgrade step's name in `listOwnedSteps`; null for any other unlock. */
function nameStep(unlock: Unlock): string | null {
	if (unlock.kind === "penUpgrade") {
		return `${unlock.pen} ${unlock.upgrade} ${String(unlock.step)}`;
	}

	return unlock.kind === "storageUpgrade" ? `${unlock.store} ${String(unlock.step)}` : null;
}

/**
 * The Level whose row of the Level table first lists an unlock, from 1, or null when no row lists
 * it (MUST-05.3, 05.5, 05.6). The facility and Storage dialogs read it (#941).
 */
export function findUnlockLevel(isListed: (row: LevelRow) => boolean): number | null {
	const { levels }: { levels: readonly LevelRow[] } = currentContent;
	const index = levels.findIndex(isListed);
	return index === -1 ? null : index + 1;
}

/**
 * The first recipe that takes `crop`, and whether a Level after `level` unlocks it; null while no
 * recipe does (#1486). The level-up says it in words and shows it as pictures.
 */
export function findCropUse(
	crop: string,
	level: number,
): { readonly recipe: Recipe; readonly isLater: boolean } | null {
	const { facilities }: { facilities: readonly Facility[] } = currentContent;
	for (const { id, recipes } of facilities) {
		const recipe = Object.values(recipes).find(({ inputs }) =>
			inputs.some(({ good }) => good === crop),
		);
		if (recipe === undefined) continue;

		const opensAt = findUnlockLevel((row) =>
			recipe.tier === 1
				? row.facilities.includes(id)
				: row.tiers.some(({ facility, tier }) => facility === id && tier === recipe.tier),
		);
		return { recipe, isLater: opensAt !== null && opensAt > level };
	}
	return null;
}

/** An unlock that stands for its Level, with the recipe a tier brings, whose good is its picture. */
export interface Highlight {
	readonly unlock: Unlock;
	readonly recipe: Recipe | null;
}

/**
 * The unlocks that stand for a Level, best first, on the level-up and the XP card: its buildings,
 * animals and crops; without any, its add-ons and what its new tiers make; without those, the
 * animals it adds to a pen, as Level 14's third cow (#1533).
 */
export function listHighlights(unlocks: readonly Unlock[]): readonly Highlight[] {
	const of = (...kinds: readonly Unlock["kind"][]): readonly Highlight[] =>
		kinds.flatMap((kind) =>
			unlocks.filter((unlock) => unlock.kind === kind).map((unlock) => ({ unlock, recipe: null })),
		);
	const tiers = [...of("addOn"), ...listTierRecipes(unlocks)];
	const animals = of("penUpgrade").filter(
		({ unlock }) => unlock.kind === "penUpgrade" && unlock.upgrade === "animals",
	);
	return [of("facility", "pen", "crop"), tiers, animals].find((list) => list.length > 0) ?? [];
}

/** Each facility's highest new tier, when that tier brings a recipe. */
function listTierRecipes(unlocks: readonly Unlock[]): readonly Highlight[] {
	const tiers = unlocks.filter((unlock) => unlock.kind === "tier");
	return tiers.flatMap((unlock) => {
		const isHighest = tiers.every(
			({ facility, tier }) => facility !== unlock.facility || tier <= unlock.tier,
		);
		const recipe = findRecipe(unlock.facility, unlock.tier);
		return isHighest && recipe !== null ? [{ unlock, recipe }] : [];
	});
}

/** The recipe `facility` makes from `tier` on; null for a tier that only works faster. */
export function findRecipe(facility: string, tier: number): Recipe | null {
	const { facilities }: { facilities: readonly Facility[] } = currentContent;
	const recipes = facilities.find(({ id }) => id === facility)?.recipes ?? {};
	return Object.values(recipes).find((recipe) => recipe.tier === tier) ?? null;
}

/** The fields of a row that unlock something: all but its threshold, coins and refill delays. */
type UnlockField = Exclude<keyof LevelRow, "xp" | "coins" | "refillSeconds">;

const readers: Record<UnlockField, (row: LevelRow) => readonly Unlock[]> = {
	crops: (row) => row.crops.map((id) => ({ kind: "crop", id })),
	facilities: (row) => row.facilities.map((id) => ({ kind: "facility", id })),
	pens: (row) => row.pens.map((id) => ({ kind: "pen", id })),
	tiers: (row) => row.tiers.map((tier) => ({ kind: "tier", ...tier })),
	addOns: (row) => row.addOns.map((id) => ({ kind: "addOn", id })),
	penUpgrades: (row) => (row.penUpgrades ?? []).map((step) => ({ kind: "penUpgrade", ...step })),
	storageUpgrades: (row) =>
		(row.storageUpgrades ?? []).map((step) => ({ kind: "storageUpgrade", ...step })),
	plots: (row) => (row.plots > 0 ? [{ kind: "plots", count: row.plots }] : []),
	orderSlots: (row) => (row.orderSlots > 0 ? [{ kind: "orderSlots", count: row.orderSlots }] : []),
	orderGoods: (row) =>
		row.orderGoods.length > 0 ? [{ kind: "orderGoods", goods: row.orderGoods }] : [],
};
