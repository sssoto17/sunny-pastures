import { currentContent, type AddOn } from "@sunny-pastures/sim";

import { findPenAnimal, isSpriteId, type SpriteId } from "@/client/sprites";
import { readLevelUnlocks, type Unlock } from "@/client/unlocks";
import { phraseUnlock } from "@/components/words/unlocks";

// The level-up's presentation model (ADR-0010, section 4a; #1486, decided in #1293): its unlocks,
// each with its picture and its words. Pure, so a test reads it without a render.

/** What a picture draws. A trough has art but no placeholder, so it names its pen's feed instead. */
export type Drawing =
	| { readonly kind: "sprite"; readonly id: SpriteId }
	| { readonly kind: "addOn"; readonly id: AddOn }
	| { readonly kind: "trough"; readonly feed: SpriteId };

/** One unlock as the level-up shows it. */
export interface Reward {
	readonly key: string;
	readonly drawing: Drawing;
	/** `up` for an upgrade, "+2" for a count; null for something new. */
	readonly mark: string | null;
	readonly name: string;
	readonly line: string;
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
		return reached === null ? [] : [{ ...reached, unlocks: reached.unlocks.map(showUnlock) }];
	});
}

function showUnlock(unlock: Unlock): Reward {
	// Unique in one Level: a kind with its own fields is listed once in the Level table.
	const key = Object.values(unlock).join("-");
	return { key, ...drawUnlock(unlock), ...phraseUnlock(unlock) };
}

/** An unlock's picture and its mark. */
function drawUnlock(unlock: Unlock): Pick<Reward, "drawing" | "mark"> {
	switch (unlock.kind) {
		case "crop":
		case "facility":
			return { drawing: drawSprite(unlock.id), mark: null };
		case "pen":
			return { drawing: drawAnimal(unlock.id), mark: null };
		case "tier":
			return { drawing: drawSprite(unlock.facility), mark: upMark };
		case "addOn":
			return { drawing: { kind: "addOn", id: unlock.id }, mark: null };
		case "penUpgrade":
			return unlock.upgrade === "animals"
				? { drawing: drawAnimal(unlock.pen), mark: "+1" }
				: { drawing: drawTrough(unlock.pen), mark: upMark };
		case "storageUpgrade":
			return { drawing: drawSprite(unlock.store), mark: upMark };
		case "plots":
			return { drawing: drawSprite("plotEmpty"), mark: `+${String(unlock.count)}` };
		case "orderSlots":
			return { drawing: drawSprite("veggieCrate"), mark: `+${String(unlock.count)}` };
		case "orderGoods":
			return { drawing: drawSprite("orderStall"), mark: null };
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
