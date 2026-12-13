import type { LevelProgress } from "@/client/store";
import { Meter, Tally } from "@/components/ui";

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

/** The coin total beside a drawn coin; the word "coins" is there for screen readers. */
export function CoinMeter({ coins }: CoinMeterProps) {
	const shown = coins.toLocaleString("en");
	return <Tally label={`${shown} coins`} value={shown} icon={<CoinIcon />} />;
}

/**
 * A gold coin with a stamped rim and a sprig, drawn rather than taken from the icon set so it reads
 * as a coin at a glance until the bought art arrives. Decoration only: the words carry the value.
 * Its fills are scene colours, which carry no text or state (DESIGN.md, "Scene").
 */
function CoinIcon() {
	return (
		<svg viewBox="0 0 32 32" aria-hidden className="size-12">
			<circle cx="16" cy="17" r="14" className="fill-warning" />
			<circle cx="16" cy="15.5" r="14" className="fill-scene-gold" />
			<circle
				cx="16"
				cy="15.5"
				r="10"
				className="fill-none stroke-warning/45"
				strokeWidth="1.5"
				strokeDasharray="1.5 2.2"
			/>
			<path
				d="M16 21.5V11m0 3.5c-1.8-.2-3.2-1.4-3.6-3.2 1.8.1 3.3 1.3 3.6 3.2Zm0 3c1.8-.2 3.2-1.4 3.6-3.2-1.8.1-3.3 1.3-3.6 3.2Z"
				className="fill-warning/70 stroke-warning/70"
				strokeWidth="1.2"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path
				d="M7.5 11.5a10 10 0 0 1 6-5.2"
				className="fill-none stroke-card/70"
				strokeWidth="2"
				strokeLinecap="round"
			/>
		</svg>
	);
}
