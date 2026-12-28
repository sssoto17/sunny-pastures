import type { AddOn } from "@sunny-pastures/sim";

import { findPenAnimal, isSpriteId, type SpriteId } from "@/client/sprites";
import type { LevelProgress } from "@/client/store";
import { listHighlights, readLevelUnlocks, type Highlight, type Unlock } from "@/client/unlocks";
import {
	capitalise,
	nameAddOn,
	nameFacilityOrPen,
	nameGood,
	phraseMoreUnlocks,
	phrasePlayer,
} from "@/components/words";
import { phraseUnlock } from "@/components/words/unlocks";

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
	/** `value` without its unit, for the panel, whose XP picture can say it. */
	readonly amount: string;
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
			amount: xp.toLocaleString("en"),
			progress: 1,
			xpLeft: null,
			label: phrasePlayer(shownName, level, null),
			valueLabel: `${xp.toLocaleString("en")} XP, the top Level`,
		};
	}

	const gained = xp - levelXp;
	const needed = nextLevelXp - levelXp;
	const amount = `${gained.toLocaleString("en")} / ${needed.toLocaleString("en")}`;
	return {
		initial,
		name: shownName,
		level,
		value: `${amount} XP`,
		amount,
		progress: needed > 0 ? gained / needed : 1,
		xpLeft: nextLevelXp - xp,
		label: phrasePlayer(shownName, level, nextLevelXp - xp),
		valueLabel: `${gained.toLocaleString("en")} of ${needed.toLocaleString("en")} XP to Level ${String(level + 1)}`,
	};
}

/**
 * One unlock the XP card pictures: a crop's, facility's, pen animal's or new good's sprite, or an
 * add-on's icon.
 */
export type UnlockPicture =
	| { readonly kind: "sprite"; readonly id: SpriteId; readonly name: string }
	| { readonly kind: "addOn"; readonly id: AddOn; readonly name: string };

/** What the XP card (#1177) says the next Level brings, read from the Level table (MUST-12). */
export interface NextLevelView {
	/** The unlocks that stand for the Level, as its level-up will show them big (`listHighlights`). */
	readonly pictures: readonly UnlockPicture[];
	/** The rest, in a small line: its coins, plots, order slots, order goods and upgrades; null for nothing. */
	readonly more: string | null;
}

/**
 * What Level `level` brings, for the XP card, without the upgrade steps in `owned`
 * (`listOwnedSteps`, #1566); null past the top Level.
 */
export function viewNextLevel(level: number, owned?: readonly string[]): NextLevelView | null {
	const next = readLevelUnlocks(level, owned);
	if (next === null) return null;

	const { coins, unlocks } = next;
	const highlights = listHighlights(unlocks);
	const rest = unlocks.filter((unlock) => highlights.every((shown) => shown.unlock !== unlock));
	const count = (kind: "plots" | "orderSlots") =>
		rest.reduce((sum, unlock) => (unlock.kind === kind ? sum + unlock.count : sum), 0);
	return {
		pictures: highlights.flatMap((highlight) => pictureHighlight(highlight, level)),
		more: phraseMoreUnlocks({
			coins,
			plots: count("plots"),
			orderSlots: count("orderSlots"),
			hasOrderGoods: rest.some(({ kind }) => kind === "orderGoods"),
			upgrades: rest.filter(({ kind }) => upgradeKinds.has(kind)).length,
		}),
	};
}

const upgradeKinds: ReadonlySet<Unlock["kind"]> = new Set([
	"tier",
	"addOn",
	"penUpgrade",
	"storageUpgrade",
]);

/** A highlight's picture; none for an id with no sprite (content ahead of the art). */
function pictureHighlight({ unlock, recipe }: Highlight, level: number): readonly UnlockPicture[] {
	if (recipe !== null) {
		const { good } = recipe.output;
		return pictureSprite(good, capitalise(nameGood(good, 1)));
	}

	switch (unlock.kind) {
		case "crop":
			return pictureSprite(unlock.id, capitalise(nameGood(unlock.id, 2)));
		case "facility":
		case "pen":
			return pictureSprite(unlock.id, nameFacilityOrPen(unlock.id));
		case "addOn":
			return [{ kind: "addOn", id: unlock.id, name: nameAddOn(unlock.id) }];
		case "penUpgrade":
			return pictureSprite(unlock.pen, phraseUnlock(unlock, level).name);
		case "tier":
		case "storageUpgrade":
		case "plots":
		case "orderSlots":
		case "orderGoods":
			return []; // the card's line sums them up
	}
}

/** A sprite's picture, a pen's being its animal. */
function pictureSprite(id: string, name: string): readonly UnlockPicture[] {
	const sprite = findPenAnimal(id) ?? id;
	return isSpriteId(sprite) ? [{ kind: "sprite", id: sprite, name }] : [];
}
