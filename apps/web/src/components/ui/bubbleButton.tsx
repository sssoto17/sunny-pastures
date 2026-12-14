import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface BubbleButtonProps {
	/** The bubble's accessible name: its picture and lines are hidden ("Plant wheat, 2 coins, 2 min"). */
	readonly label: string;
	/** The picture in the round. */
	readonly picture: ReactNode;
	/** The short lines under it: a price, a time. */
	readonly lines: readonly ReactNode[];
	/**
	 * `locked` fades its picture and pins a small lock on its corner; `short` only fades its picture.
	 * Its owner says why, in a tooltip or a reason line, and decides whether it is disabled.
	 * @default "open"
	 */
	readonly state?: "open" | "locked" | "short";
	readonly onPress?: () => void;
	readonly isDisabled?: boolean;
}

/**
 * A round choice in a strip over the map (#1091, admin 14 Dec 2026): a linen bubble with a picture
 * and two short lines under it, like a seed packet held up. Pattern: a presentational atom over
 * React Aria's Button, as PickTile is. Rejected: PickTile, a square that says which one is picked,
 * while a bubble acts at once.
 */
export function BubbleButton({
	label,
	picture,
	lines,
	state = "open",
	onPress,
	isDisabled = false,
}: BubbleButtonProps) {
	const styles = bubbleButton({ isFaded: state !== "open" });
	return (
		<AriaButton
			aria-label={label}
			data-state={state}
			className={styles.root()}
			isDisabled={isDisabled}
			{...(onPress === undefined ? {} : { onPress })}
		>
			<span aria-hidden className={styles.bubble()}>
				<span className={styles.picture()}>{picture}</span>
				{state === "locked" && (
					<span className={styles.lock()}>
						<Lock size={12} aria-hidden />
					</span>
				)}
			</span>
			{lines.map((line, index) => (
				// The lines are fixed in number and order, so their place is their key.
				<span key={index} aria-hidden className={styles.line()}>
					{line}
				</span>
			))}
		</AriaButton>
	);
}

const bubbleButton = tv({
	slots: {
		root: `grid w-16 cursor-pointer justify-items-center gap-0.5 rounded-xl p-1 select-none data-disabled:cursor-not-allowed ${focusRing}`,
		bubble: [
			"relative grid size-14 place-items-center rounded-full border border-transparent bg-card shadow-raised",
			"transition-[scale] duration-(--duration-fast) ease-out in-data-hovered:scale-105 in-data-pressed:scale-97",
			"forced-colors:border-[ButtonText]",
		].join(" "),
		lock: "absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-ink text-card",
		picture: "grid place-items-center",
		line: "inline-flex items-center gap-0.5 text-xs leading-tight font-semibold whitespace-nowrap text-ink tabular-nums",
	},
	variants: {
		// Only the picture fades: the lines and the lock keep their contrast (WCAG 1.4.3, 1.4.11).
		isFaded: {
			true: { picture: "opacity-45 grayscale" },
			false: {},
		},
	},
});
