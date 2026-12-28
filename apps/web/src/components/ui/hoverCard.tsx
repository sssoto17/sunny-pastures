import type { PointerEventHandler, ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

import { raised } from "./shared";

export interface HoverCardProps {
	/** The card's accessible name: what it is about ("Bakery"). */
	readonly label: string;
	/** The disc in the head's corner, where the card grows from: a `RingBadge`. */
	readonly disc: ReactNode;
	/** The head's name, in Fredoka. */
	readonly title: string;
	/** The head's one line under the name ("Making bread · 2 min"). */
	readonly line: string;
	/** A bar under the line, in the head's own column beside the disc: a `Meter` (#1527). */
	readonly meter?: ReactNode;
	/** Under the head, lined up with the name; left out, the card is its head alone. */
	readonly children?: ReactNode;
	/** Shrinking back into its disc before its owner takes it away (#1173). @default false */
	readonly isClosing?: boolean;
	/** A press on the disc, which covers the badge it grew from (#1369). */
	readonly onDiscPress?: () => void;
	readonly onPointerEnter?: PointerEventHandler;
	readonly onPointerLeave?: PointerEventHandler;
}

/**
 * A card over the map about one piece (#1144, admin 14 Dec 2026, decided in #1055): a linen card on
 * the float shadow whose head is a disc, a name and one line, with what follows lined up under the
 * name. It grows out of its disc as the prototype's does (#1173): a rounded box round the disc
 * grows to the card's own edges in 260 ms while the contents fade in, so on a desktop hover it
 * seems to unfold from the badge it covers; closing, it shrinks back into the disc in 160 ms. Both
 * play for every player, since a jump would be harder to follow (#1055, round 6). The disc is drawn
 * at `--map-zoom`, which its owner sets off the map, so its picture keeps the badge's size (#1369);
 * the words stay at their own. Pattern: a presentational atom; where it stands is its owner's.
 * Rejected: a React Aria popover, which takes focus and an arrow, for a card the pointer opens and
 * leaves.
 */
export function HoverCard({
	label,
	disc,
	title,
	line,
	meter,
	children,
	isClosing = false,
	onDiscPress,
	...handlers
}: HoverCardProps) {
	const styles = hoverCard({
		hasBody: children !== undefined,
		hasMeter: meter !== undefined,
		isClosing,
		isPressable: onDiscPress !== undefined,
	});
	return (
		<div role="group" aria-label={label} className={styles.root()} {...handlers}>
			<div className={styles.head()}>
				<span className={styles.disc()} onClick={onDiscPress}>
					{disc}
				</span>
				<div className="min-w-0">
					<p className={styles.title()}>{title}</p>
					<p className={styles.line()}>{line}</p>
					{meter !== undefined && <div className={styles.meter()}>{meter}</div>}
				</div>
			</div>
			{children !== undefined && <div className={styles.body()}>{children}</div>}
		</div>
	);
}

const hoverCard = tv({
	slots: {
		root: [
			raised,
			// The disc's 48 px at the map's zoom, which the rest of the card and its keyframes follow.
			"[--card-disc:calc(3rem*var(--map-zoom,1))]",
			"grid w-max max-w-[min(17rem+var(--card-disc),calc(100vw-1rem))] gap-2 p-2 pr-5 shadow-float",
			"rounded-[calc(var(--card-disc)/2+6px)_24px_24px_24px]",
		].join(" "),
		head: "grid grid-cols-[var(--card-disc)_minmax(0,1fr)] items-center gap-2.5",
		// At the top, not centred: zoomed out, the words are taller than the disc.
		disc: "block self-start size-(--card-disc) *:origin-top-left *:[scale:var(--map-zoom,1)]",
		title: "font-display text-lg leading-tight",
		line: "text-xs leading-snug font-bold text-muted tabular-nums",
		meter: "mt-1.5",
		// Lined up with the name: the disc and the head's 10 px gap.
		body: "ml-[calc(var(--card-disc)+0.625rem)]",
	},
	variants: {
		isPressable: { true: { disc: "cursor-pointer" }, false: {} },
		hasBody: { true: { root: "min-w-68 pb-2.5" }, false: {} },
		hasMeter: { true: { root: "pb-3" }, false: {} },
		// The prototype's `grow` and `shrink` (proto.js, #1173): the keyframes in globals.css.
		isClosing: {
			true: { root: "animate-[card-shrink_160ms_cubic-bezier(.4,0,1,1)_forwards]" },
			false: {
				root: "animate-[card-grow_260ms_cubic-bezier(.3,0,.15,1)] *:animate-[card-fade_260ms_linear]",
			},
		},
	},
	// Its head's two lines alone make a pill; anything more keeps the card's corners.
	compoundVariants: [{ hasBody: false, hasMeter: false, class: { root: "rounded-full" } }],
});
