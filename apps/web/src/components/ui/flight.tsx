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

/*
 * The prototype's flight (#1164; `proto.js`, `flyOut()` and `arc()` in the admin's "Plot popover
 * and the planting flow"): 650 ms over its desktop scene, pieces 110 ms apart, fanned 16 px apart
 * 12 px above the start, each on a quadratic Bézier whose control point sits at the x-midpoint,
 * 110 px above the higher end. Its speed is what reads right, so a flight takes 650 ms per 320 px
 * (the plot-to-Storage length on that scene, from the admin's recording), within a floor of the
 * prototype's 650 ms and a ceiling that still lands a far flight before the player loses it.
 */
const flyReferenceMs = 650;
const flyReferencePx = 320;
const flyMinMs = 650;
const flyMaxMs = 1400;
const flyStepMs = 110;
const fanStepPx = 16;
const fanLiftPx = 12;
/** How far above the higher end the path's control point sits, in px. */
const arcLift = 110;

/**
 * Pieces flying from one point on the screen to another, one after another (#1054, #1164): each
 * on the prototype's curved path, eased once along it, shrinking to 55%, for a time that grows
 * with the flight's length. Fixed to the viewport in a portal, so it crosses from the map to the
 * HUD over both. Decoration only: the caller says in words what moved. Pattern: one CSS keyframes
 * path (`fly-path`, the Bézier sampled, the ease baked into its stops), fed by custom properties;
 * a timer, not `animationend`, calls `onLand`, so it lands in a hidden tab too. Rejected: the Web
 * Animations API, kept out of the atoms (DESIGN.md, "CSS for motion"); `offset-path`, whose
 * `path()` coordinates browsers have placed differently; separate x and y curves, which made the
 * piece snap up and dive (#1164).
 */
export function Flight({ from, to, pieces, onLand }: FlightProps) {
	const flyMs = timeFlight(from, to);
	const total = flyMs + flyStepMs * Math.max(0, pieces.length - 1);
	// An effect event, so a parent's new `onLand` on each render doesn't restart the timer.
	const handleLand = useEffectEvent(onLand);
	useEffect(() => {
		const timer = setTimeout(handleLand, total);
		return () => {
			clearTimeout(timer);
		};
	}, [total]);

	const duration: CustomStyle = { "--duration-fly": `${String(flyMs)}ms` };
	const styles = flight();
	return createPortal(
		<span aria-hidden data-flight="" className={styles.root()} style={duration}>
			{pieces.map((piece, index) => {
				const start = {
					x: from.x + (index - (pieces.length - 1) / 2) * fanStepPx,
					y: from.y - fanLiftPx,
				};
				const path: CustomStyle = {
					"--fly-x": `${String(to.x - start.x)}px`,
					"--fly-y": `${String(to.y - start.y)}px`,
					"--fly-peak": `${String(Math.min(0, to.y - start.y) - arcLift)}px`,
				};
				return (
					<span
						// A flight's pieces never reorder, so their place is their key.
						key={index}
						className={styles.piece()}
						style={{
							...path,
							animationDelay: `${String(index * flyStepMs)}ms`,
							left: start.x,
							top: start.y,
						}}
					>
						{piece}
					</span>
				);
			})}
		</span>,
		document.body,
	);
}

/** How long a flight takes, in whole ms: the prototype's speed over its length, within bounds. */
function timeFlight(from: ScreenPoint, to: ScreenPoint): number {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	const atSpeed = Math.round((length * flyReferenceMs) / flyReferencePx);
	return Math.min(flyMaxMs, Math.max(flyMinMs, atSpeed));
}

const flight = tv({
	slots: {
		// Over the HUD (z-40) and under the dialogs' scrim (z-50).
		root: "pointer-events-none fixed inset-0 z-45",
		// `fly-path` sets each stop's own easing; between the first and last stops it runs linear.
		piece: "absolute block animate-[fly-path_var(--duration-fly)_linear_both]",
	},
});
