import { Meter as AriaMeter } from "react-aria-components";

import type { LevelProgress } from "@/client/store";

/*
 * The HUD's own meters (#907): the Level with its XP, and the coins, each a linen pill pinned to
 * the screen's edge with a round token overlapping its left end, like a game piece standing on the
 * board's rim. Pattern: two small presentational components over the store's selectors; the
 * generic `Meter` primitive stays the labelled bar for cards and popovers. Rejected: a `variant`
 * on `Meter`, which would give the primitive a HUD-only layout that no other screen uses.
 */

/** The pill both meters share: a raised linen strip with room on the left for its token. */
const pill =
	"flex h-11 min-w-0 items-center rounded-full border border-transparent bg-card text-ink shadow-raised forced-colors:border-[CanvasText]";

/** The round token over the pill's left end: 3 rem, ringed in linen so it lifts off the pill. */
const token =
	"relative z-10 -my-1 grid size-12 shrink-0 place-items-center rounded-full border-3 border-card shadow-raised forced-colors:border-[CanvasText]";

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
		<AriaMeter
			value={gained}
			minValue={0}
			maxValue={needed}
			aria-label={`Level ${String(level)}`}
			valueLabel={valueLabel}
			className="flex min-w-0 items-center"
		>
			{({ percentage }) => (
				<>
					<span
						aria-hidden
						className={`${token} bg-success font-display text-xl leading-none font-semibold text-on-accent tabular-nums`}
					>
						{level}
					</span>
					<div className={`${pill} -ml-5 flex-1 gap-2 pr-4 pl-7`}>
						<div
							data-meter-track=""
							className="h-3 min-w-12 flex-1 overflow-hidden rounded-full border border-transparent bg-inset forced-colors:border-[CanvasText]"
						>
							{/* The fill is the meter's information, so it keeps Highlight in forced colours (#842). */}
							<div
								data-meter-fill=""
								className="h-full rounded-full bg-success transition-[width] duration-(--duration-slow) ease-out forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none"
								style={{ width: `${String(percentage)}%` }}
							/>
						</div>
						{/* Shown short; the meter announces valueLabel in full. */}
						<span aria-hidden className="text-sm font-bold whitespace-nowrap tabular-nums">
							{isTop ? `${String(xp)} XP` : `${String(gained)} / ${String(needed)} XP`}
						</span>
					</div>
				</>
			)}
		</AriaMeter>
	);
}

export interface CoinMeterProps {
	readonly coins: number;
}

/** The coin total beside a drawn coin; the word "coins" is there for screen readers. */
export function CoinMeter({ coins }: CoinMeterProps) {
	return (
		<p className="flex min-w-0 items-center">
			{/* The coin stands bare on the pill's rim, as a piece would, so it needs no token ring. */}
			<span className="relative z-10 -my-1 grid size-12 shrink-0 place-items-center drop-shadow-[0_2px_3px_rgb(60_40_20/0.2)]">
				<CoinIcon />
			</span>
			<span
				className={`${pill} -ml-6 justify-end sm:min-w-28 pr-4 pl-8 font-display text-xl leading-none font-semibold tabular-nums`}
			>
				<span className="sr-only">{coins.toLocaleString("en")} coins</span>
				<span aria-hidden>{coins.toLocaleString("en")}</span>
			</span>
		</p>
	);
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
