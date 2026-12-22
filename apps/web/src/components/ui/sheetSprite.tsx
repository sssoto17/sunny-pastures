import { tv } from "tailwind-variants/lite";

import type { SheetPose } from "./walker";

export interface SheetSpriteProps {
	/** Its sheet for each pose: one row of 6 square cells, facing right. */
	readonly sheets: Readonly<Record<SheetPose, string>>;
	/** How far into its sheets' loop it starts, a share (0 to 1), so a group never moves in step. */
	readonly offset: number;
	/** A sheet failed to load, so its owner can draw something else. */
	readonly onError?: () => void;
}

/** One loop of a sheet's 6 cells, in ms: 250 ms a cell. The one place to tune the speed (#1364). */
export const sheetLoopTime = 1500;

/**
 * A creature from its sprite sheets, standing on a soft ground shadow (#1320, the pens' animals). It
 * plays one sheet, a loop in `sheetLoopTime`: the one the Walker around it names, facing the way it
 * walks (#1321), or its idle sheet facing right without one. It fills its box, one cell's size: the
 * sheet is drawn 6 boxes wide, so the art's own cell size doesn't matter. Motion always on
 * (BASE-03, #1054). Decoration: hidden from assistive technology, and its owner takes any press.
 * Pattern: CSS keyframes with `steps(6)` moving the sheet under a clipped cell, a `transform` the
 * compositor runs (code style, "CSS for motion"). Rejected: a stepped `background-position`, which
 * repaints at every frame and takes no loading hint, and a `requestAnimationFrame` loop, which
 * that rule rules out.
 */
export function SheetSprite({ sheets, offset, onError }: SheetSpriteProps) {
	const { root, shadow, cell, sheet } = sheetSprite();
	const timing = {
		animationDuration: `${String(sheetLoopTime)}ms`,
		animationDelay: `${String(Math.round(-offset * sheetLoopTime))}ms`,
	};
	return (
		<span aria-hidden className={root()}>
			<span className={shadow()} />
			<span className={cell()}>
				{/* Loaded lazily and at low priority, after the farm's own pictures, as the props are. */}
				{(["idle", "eat", "walk"] as const).map((pose) => (
					<img
						key={pose}
						alt=""
						draggable={false}
						src={sheets[pose]}
						// As every sprite loads (#1207): the HUD draws the idle sheet as a still, from one cache.
						crossOrigin="anonymous"
						loading="lazy"
						fetchPriority="low"
						decoding="async"
						className={sheet({ pose })}
						style={timing}
						onError={onError}
					/>
				))}
			</span>
		</span>
	);
}

const sheetSprite = tv({
	slots: {
		root: "pointer-events-none relative block size-full select-none",
		shadow:
			"absolute bottom-[2%] left-1/2 h-[16%] w-[55%] -translate-x-1/2 rounded-[50%] bg-scene-soil-2/60 blur-[1px]",
		cell: "absolute inset-0 [scale:var(--sheet-facing,1)_1] overflow-hidden",
		sheet:
			"absolute top-0 left-0 h-full w-[600%] max-w-none animate-[sheet-frames_steps(6)_infinite]",
	},
	variants: {
		pose: {
			idle: { sheet: "[visibility:var(--sheet-idle,visible)]" },
			eat: { sheet: "[visibility:var(--sheet-eat,hidden)]" },
			walk: { sheet: "[visibility:var(--sheet-walk,hidden)]" },
		},
	},
});
