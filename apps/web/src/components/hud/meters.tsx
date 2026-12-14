import type { LevelProgress } from "@/client/store";
import { Coin, Meter, Tally } from "@/components/ui";

/*
 * The HUD's own meters (#907): the Level with its XP, and the coins, each a linen pill pinned to
 * the screen's edge with a round piece overlapping its left end, like a game piece standing on the
 * board's rim. Pattern: two small presentational components over the store's selectors, on the
 * `Meter` atom's `hud` variant and the `Tally` atom, which own the look (#1016).
 */

export interface LevelMeterProps {
	readonly progress: LevelProgress;
}

/**
 * The Level as a green token and the XP gained since its threshold as a bar beside it; full at the
 * top Level. The meter is named "Level N" for screen readers; the token shows the number, and the
 * value is announced in words, as the old card's meter did.
 */
export function LevelMeter({ progress }: LevelMeterProps) {
	const { level, xp, levelXp, nextLevelXp } = progress;
	const isTop = nextLevelXp === null;
	const gained = isTop ? 1 : xp - levelXp;
	const needed = isTop ? 1 : nextLevelXp - levelXp;
	const valueLabel = isTop
		? `${String(xp)} XP, the top Level`
		: `${String(gained)} of ${String(needed)} XP to Level ${String(level + 1)}`;

	return (
		<Meter
			variant="hud"
			label={`Level ${String(level)}`}
			value={gained}
			max={needed}
			valueLabel={valueLabel}
			token={level}
			shortValue={isTop ? `${String(xp)} XP` : `${String(gained)} / ${String(needed)} XP`}
		/>
	);
}

export interface CoinMeterProps {
	readonly coins: number;
}

/** The coin total beside the coin; the word "coins" is there for screen readers. */
export function CoinMeter({ coins }: CoinMeterProps) {
	const shown = coins.toLocaleString("en");
	return <Tally label={`${shown} coins`} value={shown} icon={<Coin size="lg" />} />;
}
