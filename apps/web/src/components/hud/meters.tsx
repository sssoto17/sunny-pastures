import { useEffect, useRef, useState } from "react";

import type { LevelProgress } from "@/client/store";
import { Coin, Meter, RisingWords, Tally } from "@/components/ui";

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

/**
 * The coin total beside the coin; the word "coins" is there for screen readers, with the total.
 * When the total rises (an order's coins, #1054), the shown number counts up through every number
 * at an even pace, the pill bumping on each, and "+n" rises under it.
 */
export function CoinMeter({ coins }: CoinMeterProps) {
	const { shown, rise } = useCountUp(coins);
	return (
		<span className="relative block">
			<Tally
				label={`${coins.toLocaleString("en")} coins`}
				value={shown.toLocaleString("en")}
				icon={<Coin size="lg" />}
				bumpKey={rise.count > 0 && shown !== coins ? String(shown) : null}
			/>
			{rise.count > 0 && (
				<span className="absolute top-full right-4">
					<RisingWords key={rise.count} icon={<Coin size="md" />}>
						+{rise.amount.toLocaleString("en")}
					</RisingWords>
				</span>
			)}
		</span>
	);
}

/**
 * The ms between numbers when a count rises by `amount`: the whole count takes about 0.9 s, but
 * never less than 16 ms a number, so 18 takes 0.9 s and 120 about 2 s (#1054, admin 14 Dec 2026).
 */
export function findCountStepMs(amount: number): number {
	return Math.max(16, 900 / amount);
}

/**
 * The number shown while `target` counts up to it, one number per step; a fall shows at once. An
 * effect, since it runs a timer: the shown number follows the real one, never the other way.
 */
function useCountUp(target: number) {
	const [shown, setShown] = useState(target);
	const [rise, setRise] = useState({ count: 0, amount: 0 });
	// The number on screen, which a new target counts on from, even mid-count.
	const onScreen = useRef(target);

	useEffect(() => {
		const start = onScreen.current;
		if (target <= start) {
			onScreen.current = target;
			setShown(target);
			return undefined;
		}

		setRise((last) => ({ count: last.count + 1, amount: target - start }));
		const timer = setInterval(
			() => {
				onScreen.current += 1;
				setShown(onScreen.current);
				if (onScreen.current >= target) clearInterval(timer);
			},
			findCountStepMs(target - start),
		);
		return () => {
			clearInterval(timer);
		};
	}, [target]);
	return { shown, rise };
}
