import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface RisingWordsProps {
	/**
	 * `plain` rises and fades in 1.2 s ("+3 bread", "+18"); `danger` rises slowly (600 ms) in the
	 * danger red on a linen plate (AA on the grass) and fades by 2.5 s ("Barn full!"). @default "plain"
	 */
	readonly tone?: "plain" | "danger";
	/** An icon before the words, hidden from assistive tech. */
	readonly icon?: ReactNode;
	readonly children: ReactNode;
}

/**
 * A short line that rises off the board and fades (#1054): what a collect or a delivery added, or
 * why a tap did nothing. Bold Nunito in the small size, with no card or outline. It is decoration:
 * hidden from assistive tech, so the caller announces the same words in its own live region where
 * they matter. Change its `key` to play it again. Pattern: a presentational atom; rejected: a toast,
 * which stands in a corner, away from what it talks about.
 */
export function RisingWords({ tone = "plain", icon = null, children }: RisingWordsProps) {
	return (
		<span aria-hidden data-tone={tone} className={risingWords({ tone })}>
			{icon}
			{children}
		</span>
	);
}

const risingWords = tv({
	base: "pointer-events-none inline-flex items-center gap-1 text-sm font-bold whitespace-nowrap tabular-nums",
	variants: {
		tone: {
			// Ink on the grass or the HUD, as every text on the map is (DESIGN.md, "Scene").
			plain: "animate-[words-rise_1200ms_var(--ease-out)_forwards] text-ink",
			// On a linen plate: the danger red is 3.6:1 on the grass, under AA for small text (#1069
			// review; 6.2:1 on card).
			danger:
				"animate-[words-rise-slow_2500ms_var(--ease-out)_forwards] rounded-full border border-transparent bg-card px-2 py-0.5 text-danger shadow-raised forced-colors:border-[CanvasText]",
		},
	},
});
