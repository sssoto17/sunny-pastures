import type { CSSProperties, ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing, raised } from "./shared";

export interface ThoughtBubbleProps {
	/** `sm`: 34 px over an animal's head; `md`: the 52 px feed bubble, a button. */
	readonly size: "sm" | "md";
	/** What it thinks of: a sprite, 24 px (`sm`) or 36 px (`md`) across. */
	readonly picture: ReactNode;
	/** Where the missing good comes from, small on its corner; the picture fades with it. */
	readonly source?: ReactNode;
	/** A count on its top right corner: how many the barn holds. */
	readonly count?: number;
	/** `bob` drifts 3 px every 3 s; `ring` swings its picture like a bell every 4 s. @default "rest" */
	readonly motion?: "rest" | "bob" | "ring";
	/** How far into its bob it starts, in s, so neighbours don't move together. @default 0 */
	readonly offset?: number;
	/** With it, a button by this name; without, decoration hidden from assistive tech. */
	readonly press?: { readonly label: string; readonly onPress: () => void };
}

/**
 * A thought over the map (#1263, decided in #1056): a linen bubble with a small tail, raised,
 * thinking of a picture, the same size on screen at every zoom (it scales by `1 / --map-zoom`).
 * Short of the good, the picture fades and its source shows on the corner. The feed bubble rings
 * like a bell: every 4 s, 1 s after it shows, its picture lifts, tilts and swings from its top.
 * Both loops are the map's motion, so they run under reduced motion too (DESIGN.md, The Still Stall
 * Rule; the bell by the admin's decision in #1056). Pattern: a presentational atom.
 */
export function ThoughtBubble({
	size,
	picture,
	source = null,
	count,
	motion = "rest",
	offset = 0,
	press,
}: ThoughtBubbleProps) {
	const styles = thoughtBubble({ size, motion, isShort: source !== null });
	const style: CSSProperties = { animationDelay: `${String(-offset)}s` };
	const content = (
		<>
			<span className={styles.picture()}>{picture}</span>
			{source !== null && <span className={styles.source()}>{source}</span>}
			{count !== undefined && <span className={styles.count()}>{count}</span>}
		</>
	);
	if (press === undefined) {
		return (
			<span aria-hidden style={style} className={styles.root()}>
				{content}
			</span>
		);
	}

	return (
		<AriaButton aria-label={press.label} onPress={press.onPress} className={styles.root()}>
			{content}
		</AriaButton>
	);
}

const thoughtBubble = tv({
	slots: {
		root: [
			raised,
			"relative grid origin-bottom place-items-center rounded-full shadow-raised [scale:calc(1/var(--map-zoom,1))]",
			"after:absolute after:left-[30%] after:rounded-full after:bg-card",
		].join(" "),
		picture: "grid place-items-center *:size-full *:object-contain",
		source: "absolute -right-2 -bottom-1.5 grid place-items-center *:size-full *:object-contain",
		count:
			"absolute -top-1 -right-1.5 min-w-5 rounded-full bg-card px-1 text-center text-xs leading-[1.125rem] font-bold text-ink tabular-nums shadow-flat",
	},
	variants: {
		size: {
			sm: { root: "size-8.5 after:-bottom-1.5 after:size-2", picture: "size-6", source: "size-5" },
			md: {
				root: `size-13 cursor-grab touch-none after:-bottom-2 after:size-3 ${focusRing}`,
				picture: "size-9",
				source: "size-6.5",
			},
		},
		motion: {
			rest: {},
			bob: { root: "animate-[thought-bob_3s_var(--ease-in-out)_infinite]" },
			ring: { picture: "origin-[50%_8%] animate-[feed-ring_4s_var(--ease-in-out)_1s_infinite]" },
		},
		isShort: { true: { picture: "opacity-45 grayscale-60" }, false: {} },
	},
});
