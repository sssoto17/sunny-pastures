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
	/** Under the head, lined up with the name; left out, the card is its head alone. */
	readonly children?: ReactNode;
	/** Shrinking back into its disc before its owner takes it away (#1173). @default false */
	readonly isClosing?: boolean;
	readonly onPointerEnter?: PointerEventHandler;
	readonly onPointerLeave?: PointerEventHandler;
}

/**
 * A card over the map about one piece (#1144, admin 14 Dec 2026, decided in #1055): a linen card on
 * the float shadow whose head is a disc, a name and one line, with what follows lined up under the
 * name. It grows out of its disc as the prototype's does (#1173): a rounded box round the disc
 * grows to the card's own edges in 260 ms while the contents fade in, so on a desktop hover it
 * seems to unfold from the badge it covers; closing, it shrinks back into the disc in 160 ms. Both
 * play for every player, since a jump would be harder to follow (#1055, round 6). Pattern: a
 * presentational atom; where it stands is its owner's. Rejected: a React Aria popover, which takes focus and an arrow, for a card the pointer
 * opens and leaves.
 */
export function HoverCard({
	label,
	disc,
	title,
	line,
	children,
	isClosing = false,
	...handlers
}: HoverCardProps) {
	const styles = hoverCard({ hasBody: children !== undefined, isClosing });
	return (
		<div role="group" aria-label={label} className={styles.root()} {...handlers}>
			<div className={styles.head()}>
				{disc}
				<div className="min-w-0">
					<p className={styles.title()}>{title}</p>
					<p className={styles.line()}>{line}</p>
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
			"grid w-max max-w-[min(20rem,calc(100vw-1rem))] gap-2 rounded-[30px_24px_24px_24px] p-2 pr-5 shadow-float",
		].join(" "),
		head: "grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2.5",
		title: "font-display text-lg leading-tight",
		line: "text-xs leading-snug font-bold text-muted tabular-nums",
		// Lined up with the name: the disc's 48 px and the head's 10 px gap.
		body: "ml-[3.625rem]",
	},
	variants: {
		hasBody: { true: { root: "min-w-68 pb-2.5" }, false: { root: "rounded-full" } },
		// The prototype's `grow` and `shrink` (proto.js, #1173): the keyframes in globals.css.
		isClosing: {
			true: { root: "animate-[card-shrink_160ms_cubic-bezier(.4,0,1,1)_forwards]" },
			false: {
				root: "animate-[card-grow_260ms_cubic-bezier(.3,0,.15,1)] *:animate-[card-fade_260ms_linear]",
			},
		},
	},
});
