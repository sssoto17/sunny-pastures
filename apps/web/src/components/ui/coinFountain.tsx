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

/** A fountain springs this many coins and lasts this long (#1054, admin 14 Dec 2026). */
const coinCount = 12;
const fountainMs = 850;

/**
 * Coins springing out of a button and falling back with gravity (#1054): 12 coins, spread left and
 * right on high arcs, gone in 850 ms. Fixed to the viewport in a portal, over the dialogs, so it
 * shows from a button inside one. Decoration only: the coin meter says in words what was paid.
 * Pattern: the same two nested keyframes as `Flight`, one across and one up and down; the spread
 * is a fixed table, so every fountain looks the same and no randomness reaches the UI.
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
	return createPortal(
		<span aria-hidden data-fountain="" className={styles.root()}>
			{spread.map(({ x, peak, y }) => {
				const across: CustomStyle = { "--fly-x": `${String(x)}px` };
				const arc: CustomStyle = { "--fly-peak": `${String(peak)}px`, "--fly-y": `${String(y)}px` };
				return (
					<span key={x} className={styles.across()} style={{ ...across, left: at.x, top: at.y }}>
						<span className={styles.arc()} style={arc}>
							<Coin size="sm" />
						</span>
					</span>
				);
			})}
		</span>,
		document.body,
	);
}

/** Each coin's sideways reach, how high it springs and where it falls to, in px from the button. */
const spread = Array.from({ length: coinCount }, (_, index) => {
	const side = index % 2 === 0 ? -1 : 1;
	const step = Math.floor(index / 2);
	return { x: side * (12 + step * 14), peak: -(110 - step * 10), y: 40 + step * 6 };
});

const coinFountain = tv({
	slots: {
		// Over the dialogs' scrim (z-50), level with the reconnecting notice.
		root: "pointer-events-none fixed inset-0 z-60",
		across: "absolute -translate-1/2 animate-[fly-across_850ms_linear_both]",
		arc: "block animate-[fountain-arc_850ms_linear_both]",
	},
});
