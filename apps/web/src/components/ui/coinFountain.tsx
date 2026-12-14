import { useEffect, useEffectEvent } from "react";
import { createPortal } from "react-dom";
import { tv } from "tailwind-variants/lite";

import { Coin } from "./coin";
import type { CustomStyle, ScreenPoint } from "./flight";

export interface CoinFountainProps {
	/** Where the coins spring from, on the screen: the middle of the button pressed. */
	readonly at: ScreenPoint;
	/** Called once the last coin has fallen. */
	readonly onDone: () => void;
}

/** A fountain lasts this long, from the first coin's launch to the last coin's fall (#1054, #1135). */
const fountainMs = 850;

/**
 * Coins springing out of a button and falling back with gravity (#1054): 12 coins, launched a few
 * tens of ms apart, each on its own reach and height and turning as it flies, gone in 850 ms. Fixed
 * to the viewport in a portal, over the dialogs, so it shows from a button inside one. Decoration
 * only: the coin meter says in words what was paid. Pattern: the same two nested keyframes as
 * `Flight`, one across and one up and down, the inner one also turning; the spray is a fixed table,
 * so every fountain looks the same and no randomness reaches the UI. Rejected: a formula for the
 * spread, whose even steps put the coins on straight lines, a column and then a chevron (#1135).
 */
export function CoinFountain({ at, onDone }: CoinFountainProps) {
	// An effect event, so a parent's new `onDone` on each render doesn't restart the timer.
	const handleDone = useEffectEvent(onDone);
	useEffect(() => {
		const timer = setTimeout(handleDone, fountainMs);
		return () => {
			clearTimeout(timer);
		};
	}, []);

	const styles = coinFountain();
	const duration: CustomStyle = { "--fountain-fly": `${String(coinFlyMs)}ms` };
	return createPortal(
		<span aria-hidden data-fountain="" className={styles.root()} style={duration}>
			{spray.map(({ x, peak, y, delayMs, turn }) => {
				const animationDelay = `${String(delayMs)}ms`;
				const across: CustomStyle = { "--fly-x": `${String(x)}px` };
				const arc: CustomStyle = {
					"--fly-peak": `${String(peak)}px`,
					"--fly-y": `${String(y)}px`,
					"--fly-turn": `${String(turn)}deg`,
				};
				return (
					<span
						key={delayMs}
						className={styles.across()}
						style={{ ...across, left: at.x, top: at.y, animationDelay }}
					>
						<span className={styles.arc()} style={{ ...arc, animationDelay }}>
							<Coin size="sm" />
						</span>
					</span>
				);
			})}
		</span>,
		document.body,
	);
}

interface SprayCoin {
	/** Sideways reach, how high it springs and where it falls to, in px from the button. */
	readonly x: number;
	readonly peak: number;
	readonly y: number;
	/** When it launches after the first coin, in ms; each coin's is its own. */
	readonly delayMs: number;
	/** How far it turns over its flight, in degrees. */
	readonly turn: number;
}

/**
 * The 12 coins, launched over 200 ms, tuned by hand so no three line up at their peaks or where
 * they fall (#1135): the spray reads as loose, never a column or a chevron.
 */
const spray = [
	{ x: -54, peak: -95, y: 47, delayMs: 0, turn: -140 },
	{ x: 35, peak: -118, y: 35, delayMs: 20, turn: 95 },
	{ x: -16, peak: -118, y: 58, delayMs: 45, turn: 200 },
	{ x: 73, peak: -79, y: 71, delayMs: 60, turn: -75 },
	{ x: -68, peak: -77, y: 36, delayMs: 85, turn: 160 },
	{ x: 7, peak: -103, y: 71, delayMs: 100, turn: -220 },
	{ x: 54, peak: -135, y: 44, delayMs: 120, turn: 130 },
	{ x: -33, peak: -87, y: 75, delayMs: 135, turn: -110 },
	{ x: 83, peak: -64, y: 51, delayMs: 150, turn: 240 },
	{ x: -80, peak: -110, y: 66, delayMs: 170, turn: -180 },
	{ x: 22, peak: -74, y: 47, delayMs: 185, turn: 70 },
	{ x: -5, peak: -91, y: 38, delayMs: 200, turn: -260 },
] as const satisfies readonly SprayCoin[];

/** Each coin flies for this long, so the last one, launched 200 ms in, falls at `fountainMs`. */
const coinFlyMs = fountainMs - Math.max(...spray.map((coin) => coin.delayMs));

const coinFountain = tv({
	slots: {
		// Over the dialogs' scrim (z-50), level with the reconnecting notice.
		root: "pointer-events-none fixed inset-0 z-60",
		across: "absolute animate-[fly-across_var(--fountain-fly)_linear_both]",
		arc: "block animate-[fountain-arc_var(--fountain-fly)_linear_both]",
	},
});
