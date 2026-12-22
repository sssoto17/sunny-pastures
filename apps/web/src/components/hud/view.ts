import { currentContent, type AddOn, type LevelRow } from "@sunny-pastures/sim";

import { findPenAnimal, isSpriteId, type SpriteId } from "@/client/sprites";
import type { LevelProgress } from "@/client/store";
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
	/** The rest, in a small line: its coins, plots, order slots and upgrades; null for nothing. */
	readonly more: string | null;
}

/**
 * What Level `level` of `levels` brings, for the XP card; null past the top Level. A Level with no
 * crop, facility or pen to show pictures its add-ons instead, and names its tiers in the line.
 */
export function viewNextLevel(
	level: number,
	levels: readonly LevelRow[] = currentContent.levels,
): NextLevelView | null {
	const row = levels[level - 1];
	if (row === undefined) return null;

	const pictures = [
		...row.crops.flatMap((id) => pictureSprite(id, capitalise(nameGood(id, 2)))),
		...[...row.facilities, ...row.pens].flatMap((id) => pictureSprite(id, nameFacilityOrPen(id))),
	];
	const isAddOns = pictures.length === 0;
	return {
		pictures: isAddOns
			? row.addOns.map((id) => ({ kind: "addOn", id, name: nameAddOn(id) }) as const)
			: pictures,
		more: phraseMoreUnlocks({
			coins: row.coins,
			plots: row.plots,
			orderSlots: row.orderSlots,
			hasTiers: isAddOns && row.tiers.length > 0,
			hasUpgrades: hasUpgrades(row, isAddOns),
		}),
	};
}

/** A sprite's picture, a pen's being its animal, or none for an id with no sprite (content ahead of the art). */
function pictureSprite(id: string, name: string): readonly UnlockPicture[] {
	const sprite = findPenAnimal(id) ?? id;
	return isSpriteId(sprite) ? [{ kind: "sprite", id: sprite, name }] : [];
}

/** Whether the row unlocks an upgrade the line calls "upgrades": what the pictures and tiers leave. */
function hasUpgrades(row: LevelRow, isAddOns: boolean): boolean {
	const steps = (row.penUpgrades?.length ?? 0) + (row.storageUpgrades?.length ?? 0);
	return steps > 0 || (!isAddOns && row.tiers.length + row.addOns.length > 0);
}
