import { tv } from "tailwind-variants/lite";

export interface SheetSpriteProps {
	/** The sheet it plays most of the time: one row of 6 square cells. */
	readonly src: string;
	/** The sheet it switches to now and then, the same shape. */
	readonly altSrc: string;
	/** The drawn side of one cell, in px. */
	readonly size: number;
	/** How far into its 6 s loop it starts, in ms. */
	readonly offset: number;
	/** Drawn mirrored left to right: the sheets face right. */
	readonly isFlipped: boolean;
}

/**
 * A creature from a sprite sheet, standing on a soft ground shadow (#1320, the pens' animals). It
 * plays `src` for 6 loops of 750 ms (6 frames at 125 ms), then `altSrc` for 2, in a 6 s cycle that
 * starts `offset` ms in. The sheet is sized to 6 cells of `size`, so its own cell size doesn't
 * matter. Motion always on (BASE-03, #1054). Decoration: hidden from assistive technology.
 * Pattern: CSS keyframes with `steps(6)` over a background (code style, "CSS for motion"); rejected:
 * a `requestAnimationFrame` loop, which needs that rule's exception, and an `<img>` per frame.
 */
export function SheetSprite({ src, altSrc, size, offset, isFlipped }: SheetSpriteProps) {
	const { root, shadow, sheet } = sheetSprite({ isFlipped });
	const delay = { animationDelay: `${String(-offset)}ms` };
	return (
		<span aria-hidden className={root()} style={{ width: size, height: size }}>
			<span className={shadow()} />
			<span
				className={sheet({ layer: "main" })}
				style={{ ...delay, backgroundImage: `url("${src}")` }}
			/>
			<span
				className={sheet({ layer: "alt" })}
				style={{ ...delay, backgroundImage: `url("${altSrc}")` }}
			/>
		</span>
	);
}

const sheetSprite = tv({
	slots: {
		root: "pointer-events-none relative block",
		shadow:
			"absolute bottom-[2%] left-1/2 h-[16%] w-[55%] -translate-x-1/2 rounded-[50%] bg-scene-soil-2/60 blur-[1px]",
		sheet: "absolute inset-0 bg-[length:600%_100%] bg-no-repeat",
	},
	variants: {
		layer: {
			main: {
				sheet: "animate-[sheet-frames_750ms_steps(6)_infinite,sheet-rest_6s_step-end_infinite]",
			},
			alt: {
				sheet:
					"invisible animate-[sheet-frames_750ms_steps(6)_infinite,sheet-turn_6s_step-end_infinite]",
			},
		},
		isFlipped: { true: { sheet: "-scale-x-100" }, false: {} },
	},
});
