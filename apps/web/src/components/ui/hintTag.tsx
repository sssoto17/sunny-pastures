import type { CSSProperties, ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

import { softShadow } from "./shared";

export interface HintTagProps {
	/** A few words: what to do with the piece the tag points at. */
	readonly children: ReactNode;
	/**
	 * The side of the piece it stands on: `under` it, `over` it, or at a HUD `tile`, over it on a
	 * desktop and left of it on a phone, whose tiles run up the right edge. @default "under"
	 */
	readonly side?: "under" | "over" | "tile";
	/** A small, quiet line under the words. */
	readonly note?: string | undefined;
	/**
	 * How far the point the tag hangs from is from the screen's left and right edges, as CSS lengths
	 * in the tag's own px: near an edge the card moves in to stay 8 px inside it, and its arrow stays
	 * on the point. Left out, the card is centred on the point.
	 */
	readonly edges?: { readonly left: string; readonly right: string };
}

/**
 * The onboarding tag (#1439, decided in #1294): a few words on a linen card beside the piece
 * to press next, with an arrow to it. It stands at a point, the middle of its card's edge nearest
 * the piece, which the caller places. It takes no press, so what is under it does, and it is hidden from
 * assistive tech, whose words its owner says in a live region. It fades in and rises 4 px, and only
 * fades under reduced motion; it goes at once.
 * Pattern: a presentational atom at an anchor point, kept on screen by CSS alone, so nothing is
 * measured while the map moves. Rejected: `Tooltip`, which belongs to a trigger's hover and focus,
 * and `Popover`, which takes focus and presses.
 */
export function HintTag({ children, side = "under", note, edges }: HintTagProps) {
	const style: CSSProperties & Record<`--${string}`, string> =
		edges === undefined ? {} : { "--hint-left": edges.left, "--hint-right": edges.right };
	const styles = hintTag({ side });
	return (
		<span aria-hidden data-hint-tag="" data-side={side} className={styles.root()} style={style}>
			<span className={styles.card()}>
				{children}
				{note !== undefined && <span className={styles.note()}>{note}</span>}
			</span>
			<svg width={14} height={7} viewBox="0 0 14 7" className={styles.arrow()}>
				{/* Its foot runs 2 px into the card, or the map shows between them where their edges
				    don't land on whole pixels. */}
				<path d="M0 9 V7 L7 0 L14 7 V9" />
			</svg>
		</span>
	);
}

const hintTag = tv({
	slots: {
		root: "pointer-events-none relative block size-0 animate-[hint-in_var(--duration-base)_var(--ease-out)] motion-reduce:[--hint-rise:0px]",
		card: [
			"absolute left-0 w-max max-w-[210px] rounded-md border border-transparent bg-card px-3 py-2",
			"text-center text-sm leading-[1.35] font-bold text-ink tabular-nums forced-colors:border-[CanvasText]",
			"translate-x-[clamp(8px_-_var(--hint-left,100vw),-50%,var(--hint-right,100vw)_-_8px_-_100%)]",
			softShadow,
		].join(" "),
		note: "block text-xs leading-[1.35] font-semibold text-muted",
		arrow:
			"absolute overflow-visible fill-card forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText]",
	},
	variants: {
		side: {
			under: { card: "top-0", arrow: "bottom-0 -left-[7px]" },
			over: { card: "bottom-0", arrow: "top-0 -left-[7px] rotate-180" },
			tile: {
				card: "bottom-0 phone:right-0 phone:bottom-auto phone:left-auto phone:translate-x-0 phone:-translate-y-1/2",
				// On a phone it points right: turned about its middle, 3.5 px past the card's edge.
				arrow:
					"top-0 -left-[7px] rotate-180 phone:-top-[3.5px] phone:-left-[3.5px] phone:rotate-90",
			},
		},
	},
});
