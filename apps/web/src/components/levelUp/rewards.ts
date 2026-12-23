import { currentContent, type AddOn, type Facility, type Recipe } from "@sunny-pastures/sim";

import { findPenAnimal, isSpriteId, type SpriteId } from "@/client/sprites";
import { findCropUse, readLevelUnlocks, type Unlock } from "@/client/unlocks";
import { phraseUnlock } from "@/components/words/unlocks";

// The level-up's presentation model (ADR-0010, section 4a; #1486, decided in #1293): its unlocks,
// each with its picture, its words and what goes in and comes out. Pure, so a test reads it without a render.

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

/** One Level reached: its level-up coins and what it unlocks. */
export interface LevelReward {
	readonly level: number;
	readonly coins: number;
	readonly unlocks: readonly Reward[];
}

/** The mark of an upgrade, which the picture draws as an ↑. */
const upMark = "up";

/** The rewards of Levels `from` through `to`, in order; empty when `to` is below `from`. */
export function listRewards(from: number, to: number): readonly LevelReward[] {
	return currentContent.levels.flatMap((_, i) => {
		const reached = i + 1 >= from && i + 1 <= to ? readLevelUnlocks(i + 1) : null;
		return reached === null
			? []
			: [{ ...reached, unlocks: reached.unlocks.map((each) => showUnlock(each, i + 1)) }];
	});
}

function showUnlock(unlock: Unlock, level: number): Reward {
	return {
		// Unique in one Level: a kind with its own fields is listed once in the Level table.
		key: Object.values(unlock).join("-"),
		...drawUnlock(unlock, level),
		...phraseUnlock(unlock, level),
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

function findRecipe(facility: string, tier: number): Recipe | null {
	const { facilities }: { facilities: readonly Facility[] } = currentContent;
	const recipes = facilities.find(({ id }) => id === facility)?.recipes ?? {};
	return Object.values(recipes).find((recipe) => recipe.tier === tier) ?? null;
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
