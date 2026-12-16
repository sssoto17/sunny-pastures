import type { LevelProgress } from "@/client/store";
import { phrasePlayer } from "@/components/words";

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
	};
}
