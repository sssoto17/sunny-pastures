import type { CSSProperties, ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface RingBadgeProps {
	/** The picture in its middle: a `GoodPicture` at `xs`. */
	readonly picture: ReactNode;
	/** How far the work is, from 0 to 1, drawn as the ring's green arc clockwise from the top. */
	readonly progress: number;
}

/**
 * A working building's badge on the map (#1144, admin 14 Dec 2026, decided in #1055): a 48 px linen
 * disc holding what is being made, ringed by its progress in hedge green over a pale track, raised
 * on the float shadow. Decoration: the building's own name and its hover say the same in words, so
 * it is hidden from assistive tech (DESIGN.md, Never Colour Alone). Pattern: a presentational atom,
 * the progress passed in as a CSS variable, since only the ring's angle changes each second.
 * Rejected: an SVG circle with a dash offset, which needs a radius and a circumference to keep in
 * step with the size.
 */
export function RingBadge({ picture, progress }: RingBadgeProps) {
	const turn = Math.min(1, Math.max(0, progress));
	const style: CSSProperties & Record<"--ring", string> = {
		"--ring": `${String(Math.round(turn * 360))}deg`,
	};
	return (
		<span aria-hidden data-progress={turn.toFixed(2)} style={style} className={ringBadge()}>
			{picture}
		</span>
	);
}

const ringBadge = tv({
	base: [
		"relative grid size-12 place-items-center rounded-full shadow-float",
		"bg-[conic-gradient(var(--color-success)_var(--ring),color-mix(in_srgb,var(--color-card)_60%,transparent)_0)]",
		// The linen disc inside the 4 px ring, under the picture.
		"before:absolute before:inset-1 before:rounded-full before:bg-card *:relative",
		"forced-colors:border forced-colors:border-[CanvasText]",
	].join(" "),
});
