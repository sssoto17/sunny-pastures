import { currentContent, type AddOn, type Recipe } from "@sunny-pastures/sim";

import { findPenAnimal, isSpriteId, type SpriteId } from "@/client/sprites";
import {
	findCropUse,
	findRecipe,
	listHighlights,
	readLevelUnlocks,
	type LevelUnlocks,
	type Unlock,
} from "@/client/unlocks";
import { phraseRecipeUnlock, phraseUnlock } from "@/components/words/unlocks";

// The level-up's presentation model (ADR-0010, section 4a; #1486, decided in #1293): which unlocks
// take the big places and which stand small under "Also new", each with its picture, its words and
// what goes in and comes out. Pure, so a test reads it without a render.

/** What a picture draws. A trough has art but no placeholder, so it names its pen's feed instead. */
export type Drawing =
	| { readonly kind: "sprite"; readonly id: SpriteId }
	| { readonly kind: "addOn"; readonly id: AddOn }
	| { readonly kind: "trough"; readonly feed: SpriteId };

/** What goes in and what comes out: "cow feed → milk". */
export interface Making {
	readonly from: readonly SpriteId[];
	readonly to: SpriteId;
}

/** One unlock as the level-up shows it. */
export interface Reward {
	readonly key: string;
	readonly drawing: Drawing;
	/** `up` for an upgrade, "+2" for a count; null for something new. */
	readonly mark: string | null;
	readonly name: string;
	readonly line: string;
	readonly making: Making | null;
}

/** One level-up, for the Levels gained at once. */
export interface LevelUpView {
	/** The newest Level. */
	readonly level: number;
	readonly coins: number;
	/** Up to three: the newest Level's. */
	readonly big: readonly Reward[];
	readonly small: readonly Reward[];
}

/** The mark of an upgrade, which the picture draws as an ↑. */
const upMark = "up";

const bigPlaces = 3;

/**
 * The level-up for Levels `from` through `to`, or null when there is none. The newest Level keeps
 * the big places; the earlier Levels' big things come first among the small ones, and the coins,
 * plots, order slots and order goods add up (#1293). The upgrade steps in `owned`
 * (`listOwnedSteps`) are left out, since the farm has them already (#1566).
 */
export function viewLevelUp(
	from: number,
	to: number,
	owned: readonly string[] = [],
): LevelUpView | null {
	const levels = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) =>
		readLevelUnlocks(from + i, owned),
	).filter((reached) => reached !== null);
	const top = levels.at(-1);
	if (top === undefined) return null;

	const split = levels.map(splitLevel);
	return {
		level: top.level,
		coins: levels.reduce((sum, { coins }) => sum + coins, 0),
		big: split.at(-1)?.big ?? [],
		small: [
			...split.slice(0, -1).flatMap(({ big }) => big),
			...split.flatMap(({ small }) => small),
			...addUp(levels).map((unlock) => showUnlock(unlock, top.level)),
		],
	};
}

interface SplitLevel {
	readonly big: readonly Reward[];
	readonly small: readonly Reward[];
}

/**
 * One Level's big things and its upgrades. Big are the unlocks that stand for it (`listHighlights`);
 * a tier that stands for it shows what it makes.
 */
function splitLevel({ level, unlocks }: LevelUnlocks): SplitLevel {
	const big = listHighlights(unlocks).slice(0, bigPlaces);
	const shown = new Set<Unlock>(big.map(({ unlock }) => unlock));
	const rest = unlocks.filter((unlock) => !shown.has(unlock) && !isAddedUp(unlock));
	return {
		big: big.map(({ unlock, recipe }) =>
			recipe === null || unlock.kind !== "tier"
				? showUnlock(unlock, level)
				: showRecipe(unlock.facility, recipe, unlocks),
		),
		small: rest.map((unlock) => showUnlock(unlock, level)),
	};
}

/** Whether `addUp` shows this unlock, added up over every Level gained. */
function isAddedUp({ kind }: Unlock): boolean {
	return kind === "plots" || kind === "orderSlots" || kind === "orderGoods";
}

/** The plots, order slots and order goods of every Level, each added up into one unlock. */
function addUp(levels: readonly LevelUnlocks[]): readonly Unlock[] {
	const all = levels.flatMap(({ unlocks }) => unlocks);
	const count = (kind: "plots" | "orderSlots"): readonly Unlock[] => {
		const sum = all.reduce((total, each) => (each.kind === kind ? total + each.count : total), 0);
		return sum > 0 ? [{ kind, count: sum }] : [];
	};
	const goods = all.flatMap((each) => (each.kind === "orderGoods" ? each.goods : []));
	return [
		...count("plots"),
		...count("orderSlots"),
		...(goods.length > 0 ? [{ kind: "orderGoods", goods } as const] : []),
	];
}

function showUnlock(unlock: Unlock, level: number): Reward {
	return {
		// Unique in one level-up: a kind with its own fields is listed once in the Level table.
		key: Object.values(unlock).join("-"),
		...drawUnlock(unlock, level),
		...phraseUnlock(unlock, level),
	};
}

function showRecipe(facility: string, recipe: Recipe, unlocks: readonly Unlock[]): Reward {
	const { good } = recipe.output;
	const tiers = unlocks.filter((unlock) => unlock.kind === "tier" && unlock.facility === facility);
	return {
		key: `recipe-${good}`,
		drawing: drawSprite(good),
		mark: null,
		// With two tiers at one Level, the recipe takes the last of them.
		...phraseRecipeUnlock(facility, good, tiers.length === 1),
		making: showMaking(recipe),
	};
}

/** An unlock's picture, its mark and what it makes. */
function drawUnlock(unlock: Unlock, level: number): Pick<Reward, "drawing" | "mark" | "making"> {
	const plain = { mark: null, making: null };
	switch (unlock.kind) {
		case "crop":
			return {
				drawing: drawSprite(unlock.id),
				mark: null,
				making: findCropMaking(unlock.id, level),
			};
		case "facility":
			return { drawing: drawSprite(unlock.id), mark: null, making: findMaking(unlock.id, 1) };
		case "pen":
			return { drawing: drawAnimal(unlock.id), mark: null, making: findPenMaking(unlock.id) };
		case "tier":
			return {
				drawing: drawSprite(unlock.facility),
				mark: upMark,
				making: findMaking(unlock.facility, unlock.tier),
			};
		case "addOn":
			return { ...plain, drawing: { kind: "addOn", id: unlock.id } };
		case "penUpgrade":
			return unlock.upgrade === "animals"
				? { ...plain, drawing: drawAnimal(unlock.pen), mark: "+1" }
				: { ...plain, drawing: drawTrough(unlock.pen), mark: upMark };
		case "storageUpgrade":
			return { ...plain, drawing: drawSprite(unlock.store), mark: upMark };
		case "plots":
			return { ...plain, drawing: drawSprite("plotEmpty"), mark: `+${String(unlock.count)}` };
		case "orderSlots":
			return { ...plain, drawing: drawSprite("veggieCrate"), mark: `+${String(unlock.count)}` };
		case "orderGoods":
			return { ...plain, drawing: drawSprite("orderStall") };
	}
}

function drawSprite(id: string): Drawing {
	// Content ahead of the art (a good with no picture yet) shows the farm's own crate.
	return { kind: "sprite", id: isSpriteId(id) ? id : "veggieCrate" };
}

function drawAnimal(pen: string): Drawing {
	return drawSprite(findPenAnimal(pen) ?? pen);
}

function drawTrough(pen: string): Drawing {
	const feed = currentContent.pens.find(({ id }) => id === pen)?.feed ?? pen;
	return isSpriteId(feed) ? { kind: "trough", feed } : drawAnimal(pen);
}

/** What a facility makes at `tier`, or null for a tier with no recipe of its own. */
function findMaking(facility: string, tier: number): Making | null {
	const recipe = findRecipe(facility, tier);
	return recipe === null ? null : showMaking(recipe);
}

/** What a crop goes into, unless a later Level unlocks it. */
function findCropMaking(crop: string, level: number): Making | null {
	const use = findCropUse(crop, level);
	return use === null || use.isLater ? null : showMaking(use.recipe);
}

function findPenMaking(pen: string): Making | null {
	const rule = currentContent.pens.find(({ id }) => id === pen);
	return rule === undefined ? null : showGoods([rule.feed], rule.product);
}

function showMaking({ inputs, output }: Recipe): Making | null {
	return showGoods(
		inputs.map(({ good }) => good),
		output.good,
	);
}

/** Pictures only: null when a good has none, since half a chain says nothing. */
function showGoods(from: readonly string[], to: string): Making | null {
	const pictures = from.filter(isSpriteId);
	return pictures.length === from.length && isSpriteId(to) ? { from: pictures, to } : null;
}
