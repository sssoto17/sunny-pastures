import type { CSSProperties, ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface GoodsTokenProps {
	/** What a press does, in words, for assistive tech ("Collect 3 bread from the bakery"). */
	readonly label: string;
	/** The waiting pieces' pictures, hidden from assistive tech; the first 3 are fanned in it. */
	readonly pictures: readonly ReactNode[];
	/** How many pieces wait: "×n" shows beside the pictures from 2 on. */
	readonly count: number;
	/**
	 * `rest` waves; `pop` grows, then shrinks to nothing, as the pieces leave; `shake` says no.
	 * @default "rest"
	 */
	readonly motion?: "rest" | "pop" | "shake";
	/**
	 * Change it to play `motion` again (a second refused tap). Only the pill inside remounts: the
	 * button keeps its place, so keyboard focus stays on it. @default 0
	 */
	readonly motionKey?: number;
	readonly onPress?: () => void;
	readonly isDisabled?: boolean;
}

/** The pictures fanned in a token: at most this many, then "×n" (#1054). */
const fanned = 3;
/** The wave's hop runs from one picture to the next this many ms apart (#1054). */
const waveStepMs = 90;

/**
 * Finished goods waiting on the map (#1054, admin 14 Dec 2026): a linen token with up to three of
 * the pieces' pictures fanned in it and "×n" beside them, standing over the building that made
 * them. Every 6 s the pictures hop 7 px in turn, for as long as the token stands; the motion is on
 * for every player (BASE-03, changed 14 Dec 2026), and the label says in words what waits. The
 * token is never smaller than 44 × 44 CSS px, however far the map is zoomed out: it scales by
 * `max(1, 1 / --map-zoom)`, which the map sets on its content (WCAG 2.5.8 at every zoom).
 * Pattern: a presentational atom over React Aria's Button, as SpriteButton is. Rejected: the
 * attention Badge, which names a count but isn't a button.
 */
export function GoodsToken({
	label,
	pictures,
	count,
	motion = "rest",
	motionKey = 0,
	onPress,
	isDisabled = false,
}: GoodsTokenProps) {
	const styles = goodsToken({ motion });
	return (
		<span className={styles.zoom()} style={zoomStyle}>
			<AriaButton
				aria-label={label}
				data-motion={motion}
				className={styles.root()}
				isDisabled={isDisabled}
				{...(onPress === undefined ? {} : { onPress })}
			>
				<span key={motionKey} data-pill="" className={styles.pill()}>
					<span aria-hidden className={styles.fan()}>
						{pictures.slice(0, fanned).map((picture, index) => (
							<span
								// The pictures are a fixed fan, never reordered, so their place is their key.
								key={index}
								data-piece=""
								className={styles.piece()}
								style={{ animationDelay: `${String(index * waveStepMs)}ms`, rotate: tilts[index] }}
							>
								{picture}
							</span>
						))}
					</span>
					{count >= 2 && (
						<span aria-hidden className={styles.count()}>
							×{count}
						</span>
					)}
				</span>
			</AriaButton>
		</span>
	);
}

/** Each fanned picture leans a little, like pieces dropped in a bowl. */
const tilts = ["-8deg", "0deg", "8deg"] as const;

/** Grows the token back to its CSS size when the map is zoomed out (the map sets `--map-zoom`). */
const zoomStyle: CSSProperties = {
	display: "inline-block",
	scale: "max(1, calc(1 / var(--map-zoom, 1)))",
	transformOrigin: "bottom center",
};

const goodsToken = tv({
	slots: {
		zoom: "",
		// The button holds focus and its ring; the pill inside moves, so a replay never remounts it.
		root: `inline-flex min-h-11 min-w-11 cursor-pointer rounded-full select-none ${focusRing}`,
		pill: "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-transparent bg-card px-2 py-1 text-ink shadow-raised forced-colors:border-[ButtonText]",
		fan: "flex items-end",
		piece:
			"-mx-1 inline-block animate-[goods-wave_6s_var(--ease-in-out)_infinite] first:ml-0 last:mr-0",
		count: "font-display text-base leading-none font-semibold tabular-nums",
	},
	variants: {
		motion: {
			rest: {},
			pop: { pill: "animate-[token-pop_220ms_var(--ease-out)_forwards]" },
			shake: { pill: "animate-[token-shake_var(--duration-slow)_var(--ease-in-out)]" },
		},
	},
});
