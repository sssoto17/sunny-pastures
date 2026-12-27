import type { AddOn, LevelRow } from "@sunny-pastures/sim";

import { findPenAnimal, isSpriteId, type SpriteId } from "@/client/sprites";
import type { LevelProgress } from "@/client/store";
import { readLevelUnlocks, type Unlock } from "@/client/unlocks";
import {
	capitalise,
	nameAddOn,
	nameFacilityOrPen,
	nameGood,
	phraseMoreUnlocks,
	phrasePlayer,
} from "@/components/words";

// The HUD's presentation model (ADR-0010, section 4a; #1002): what the player panel shows, derived
// from the farm's Level progress and the display name. Pure, so a test reads it without a render.

/** What the player panel (#1177) shows. */
export interface PlayerView {
	/** The name's first letter, on the avatar. */
	readonly initial: string;
	readonly name: string;
	readonly level: number;
	/** "18 / 30 XP" toward the next Level, or the farm's whole XP at the top Level ("1,240 XP"). */
	readonly value: string;
	/** How full the bar is, from 0 to 1: full at the top Level. */
	readonly progress: number;
	/** The XP still needed for the next Level; null at the top Level. */
	readonly xpLeft: number | null;
	/** The panel's name for assistive tech. */
	readonly label: string;
	/** The XP card's bar, in words for assistive tech. */
	readonly valueLabel: string;
}

/** The player panel's view of `progress`, for the player called `name` (null before it is set). */
export function viewPlayer(name: string | null, progress: LevelProgress): PlayerView {
	const { level, xp, levelXp, nextLevelXp } = progress;
	const shownName = name ?? "";
	const initial = (Array.from(shownName.trim())[0] ?? "").toLocaleUpperCase("en");
	if (nextLevelXp === null) {
		return {
			initial,
			name: shownName,
			level,
			value: `${xp.toLocaleString("en")} XP`,
			progress: 1,
			xpLeft: null,
			label: phrasePlayer(shownName, level, null),
			valueLabel: `${xp.toLocaleString("en")} XP, the top Level`,
		};
	}

	const gained = xp - levelXp;
	const needed = nextLevelXp - levelXp;
	return {
		initial,
		name: shownName,
		level,
		value: `${gained.toLocaleString("en")} / ${needed.toLocaleString("en")} XP`,
		progress: needed > 0 ? gained / needed : 1,
		xpLeft: nextLevelXp - xp,
		label: phrasePlayer(shownName, level, nextLevelXp - xp),
		valueLabel: `${gained.toLocaleString("en")} of ${needed.toLocaleString("en")} XP to Level ${String(level + 1)}`,
	};
}

/** One unlock the XP card pictures: a crop's, facility's or pen animal's sprite, or an add-on's icon. */
export type UnlockPicture =
	| { readonly kind: "sprite"; readonly id: SpriteId; readonly name: string }
	| { readonly kind: "addOn"; readonly id: AddOn; readonly name: string };

/** What the XP card (#1177) says the next Level brings, read from the Level table (MUST-12). */
export interface NextLevelView {
	/** Each crop, facility and pen it unlocks; its add-ons when it unlocks none of those. */
	readonly pictures: readonly UnlockPicture[];
	/** The rest, in a small line: its coins, plots, order slots, order goods and upgrades; null for nothing. */
	readonly more: string | null;
}

/**
 * What Level `level` of `levels` brings, for the XP card; null past the top Level. A Level with no
 * crop, facility or pen to show pictures its add-ons instead, and names its tiers in the line.
 */
export function viewNextLevel(level: number, levels?: readonly LevelRow[]): NextLevelView | null {
	const next = readLevelUnlocks(level, levels);
	if (next === null) return null;

	const { coins, unlocks } = next;
	const pictures = unlocks.flatMap(pictureUnlock);
	const addOns = unlocks.flatMap(pictureAddOn);
	const isAddOns = pictures.length === 0;
	const count = (kind: "plots" | "orderSlots") =>
		unlocks.reduce((sum, unlock) => (unlock.kind === kind ? sum + unlock.count : sum), 0);
	const has = (...kinds: readonly Unlock["kind"][]) =>
		unlocks.some((unlock) => kinds.includes(unlock.kind));
	return {
		pictures: isAddOns ? addOns : pictures,
		more: phraseMoreUnlocks({
			coins,
			plots: count("plots"),
			orderSlots: count("orderSlots"),
			hasOrderGoods: has("orderGoods"),
			hasTiers: isAddOns && has("tier"),
			// What the pictures and the tiers leave.
			hasUpgrades: has(
				"penUpgrade",
				"storageUpgrade",
				...(isAddOns ? [] : (["tier", "addOn"] as const)),
			),
		}),
	};
}

/** A sprite's picture, a pen's being its animal, or none for an id with no sprite (content ahead of the art). */
function pictureSprite(id: string, name: string): readonly UnlockPicture[] {
	const sprite = findPenAnimal(id) ?? id;
	return isSpriteId(sprite) ? [{ kind: "sprite", id: sprite, name }] : [];
}

/** The picture of a crop, facility or pen; none for a kind the card's line sums up. */
function pictureUnlock(unlock: Unlock): readonly UnlockPicture[] {
	switch (unlock.kind) {
		case "crop":
			return pictureSprite(unlock.id, capitalise(nameGood(unlock.id, 2)));
		case "facility":
		case "pen":
			return pictureSprite(unlock.id, nameFacilityOrPen(unlock.id));
		case "tier":
		case "addOn":
		case "penUpgrade":
		case "storageUpgrade":
		case "plots":
		case "orderSlots":
		case "orderGoods":
			return [];
	}
}

function pictureAddOn(unlock: Unlock): readonly UnlockPicture[] {
	return unlock.kind === "addOn"
		? [{ kind: "addOn", id: unlock.id, name: nameAddOn(unlock.id) }]
		: [];
}
