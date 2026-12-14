import { useEffect, useEffectEvent, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { tv } from "tailwind-variants/lite";

/** A point on the screen, in CSS px from the viewport's top left. */
export interface ScreenPoint {
	readonly x: number;
	readonly y: number;
}

export interface FlightProps {
	/** Where the pieces take off and land, on the screen. */
	readonly from: ScreenPoint;
	readonly to: ScreenPoint;
	/** One picture per piece, hidden from assistive tech. */
	readonly pieces: readonly ReactNode[];
	/** Called once, as the last piece lands. */
	readonly onLand: () => void;
}

/** A style that sets custom properties, which the keyframes read. */
export type CustomStyle = CSSProperties & Record<`--${string}`, string>;

/**
 * Each piece flies for this long, the next one `flyStepMs` after it (#1054; slowed by the admin,
 * 14 Dec 2026, #1133). The flight sets `--duration-fly` from it on its root, so the keyframes and
 * the landing timer read one number; a test pins globals.css's token to it.
 */
const flyMs = 850;
const flyStepMs = 140;
/** How far above the higher end the arc peaks, in px. */
const arcHeight = 90;

/**
 * Pieces arcing from one point on the screen to another, one after another (#1054): each flies
 * for `--duration-fly` (850 ms), 140 ms after the one before, on a high arc, shrinking to 55%.
 * Fixed to the viewport in a portal, so it crosses from the map to the HUD over both. Decoration
 * only: the caller says in words what moved. Pattern: CSS keyframes on two nested elements (the
 * across and the up-and-down), fed by custom properties; a timer, not `animationend`, calls
 * `onLand`, so it lands in a hidden tab too. Rejected: the Web Animations API, kept out of the
 * atoms (DESIGN.md, "CSS for motion").
 */
export function Flight({ from, to, pieces, onLand }: FlightProps) {
	const total = flyMs + flyStepMs * Math.max(0, pieces.length - 1);
	// An effect event, so a parent's new `onLand` on each render doesn't restart the timer.
	const handleLand = useEffectEvent(onLand);
	useEffect(() => {
		const timer = setTimeout(handleLand, total);
		return () => {
			clearTimeout(timer);
		};
	}, [total]);

	const across: CustomStyle = { "--fly-x": `${String(to.x - from.x)}px` };
	const arc: CustomStyle = {
		"--fly-y": `${String(to.y - from.y)}px`,
		"--fly-peak": `${String(Math.min(0, to.y - from.y) - arcHeight)}px`,
	};
	const duration: CustomStyle = { "--duration-fly": `${String(flyMs)}ms` };
	const styles = flight();
	return createPortal(
		<span aria-hidden data-flight="" className={styles.root()} style={duration}>
			{pieces.map((piece, index) => {
				const delay = { animationDelay: `${String(index * flyStepMs)}ms` };
				return (
					<span
						// A flight's pieces never reorder, so their place is their key.
						key={index}
						className={styles.across()}
						style={{ ...across, ...delay, left: from.x, top: from.y }}
					>
						<span className={styles.arc()} style={{ ...arc, ...delay }}>
							{piece}
						</span>
					</span>
				);
			})}
		</span>,
		document.body,
	);
}

const flight = tv({
	slots: {
		// Over the HUD (z-40) and under the dialogs' scrim (z-50).
		root: "pointer-events-none fixed inset-0 z-45",
		across: "absolute animate-[fly-across_var(--duration-fly)_linear_both]",
		arc: "block animate-[fly-arc_var(--duration-fly)_linear_both]",
	},
});
