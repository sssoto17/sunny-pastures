import { tv } from "tailwind-variants/lite";

export interface SheetSpriteProps {
	/** The sheet it plays most of the time: one row of 6 square cells. */
	readonly src: string;
	/** The sheet it turns to now and then, the same shape. */
	readonly altSrc: string;
	/** How far into its cycle it starts, as a share of it (0 to 1), so a group never moves in step. */
	readonly offset: number;
	/** Drawn mirrored left to right: the sheets face right. @default false */
	readonly isFlipped?: boolean;
	/** Either sheet failed to load, so its owner can draw something else. */
	readonly onError?: () => void;
}

/** One loop of a sheet's 6 cells, in ms: 250 ms a cell. The one place to tune the speed (#1364). */
export const sheetLoopTime = 1500;

/** The whole cycle, in ms: 8 loops, 6 of the main sheet and 2 of the other (globals.css, 75%). */
const cycleTime = 8 * sheetLoopTime;

/**
 * A creature from a sprite sheet, standing on a soft ground shadow (#1320, the pens' animals). It
 * plays `src` for 6 loops, then `altSrc` for 2, in a cycle that starts `offset` of the way in.
 * It fills its box, one cell's size: the sheet is drawn 6 boxes wide, so the art's own cell size
 * doesn't matter. Motion always on (BASE-03, #1054). Decoration: hidden from assistive technology,
 * and its owner takes any press.
 * Pattern: CSS keyframes with `steps(6)` moving the sheet under a clipped cell, a `transform` the
 * compositor runs (code style, "CSS for motion"). Rejected: a stepped `background-position`, which
 * repaints at every frame and takes no loading hint, and a `requestAnimationFrame` loop, which
 * that rule rules out.
 */
export function SheetSprite({ src, altSrc, offset, isFlipped = false, onError }: SheetSpriteProps) {
	const { root, shadow, cell, sheet } = sheetSprite({ isFlipped });
	const timing = {
		animationDuration: `${String(sheetLoopTime)}ms, ${String(cycleTime)}ms`,
		animationDelay: `${String(Math.round(-offset * cycleTime))}ms`,
	};
	return (
		<span aria-hidden className={root()}>
			<span className={shadow()} />
			<span className={cell()}>
				<Sheet src={src} className={sheet({ turn: "rest" })} style={timing} onError={onError} />
				<Sheet src={altSrc} className={sheet({ turn: "turn" })} style={timing} onError={onError} />
			</span>
		</span>
	);
}

interface SheetProps {
	readonly src: string;
	readonly className: string;
	readonly style: { readonly animationDuration: string; readonly animationDelay: string };
	readonly onError: (() => void) | undefined;
}

/** One sheet: loaded lazily and at low priority, after the farm's own pictures, as the props are. */
function Sheet({ src, className, style, onError }: SheetProps) {
	return (
		<img
			alt=""
			draggable={false}
			src={src}
			loading="lazy"
			fetchPriority="low"
			decoding="async"
			className={className}
			style={style}
			onError={onError}
		/>
	);
}

const sheetSprite = tv({
	slots: {
		root: "pointer-events-none relative block size-full select-none",
		shadow:
			"absolute bottom-[2%] left-1/2 h-[16%] w-[55%] -translate-x-1/2 rounded-[50%] bg-scene-soil-2/60 blur-[1px]",
		cell: "absolute inset-0 overflow-hidden",
		sheet: "absolute top-0 left-0 h-full w-[600%] max-w-none",
	},
	variants: {
		// Both step the cells all the time; `sheet-rest` and `sheet-turn` show one of them at a time.
		// The times are inline, from `sheetLoopTime`.
		turn: {
			rest: {
				sheet: "animate-[sheet-frames_steps(6)_infinite,sheet-rest_step-end_infinite]",
			},
			turn: {
				sheet: "invisible animate-[sheet-frames_steps(6)_infinite,sheet-turn_step-end_infinite]",
			},
		},
		isFlipped: { true: { cell: "-scale-x-100" }, false: {} },
	},
});
