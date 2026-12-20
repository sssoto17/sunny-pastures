import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export interface StepLineProps {
	/** A 24 px picture: the store, or the coin. Hidden from assistive tech. */
	readonly picture: ReactNode;
	/** Over the value, extra small and muted: "Increase capacity"; none for the coin line. */
	readonly heading?: string;
	/** "75 → 100": tabular, never broken across lines. */
	readonly value: string;
	/** What a screen reader hears in its place: "Holds 75 now, 100 after". */
	readonly label: string;
}

/**
 * What a purchase changes, now and after (#1265; the admin's round 4 wording and spacing in
 * #1146): the picture, an 8 px gap, then the heading over "75 → 100" at a line height of 1.15. The
 * arrow and numbers never break apart. Pattern: a presentational atom whose words are its
 * caller's; the shown line is hidden from assistive tech, which hears `label` in words instead of
 * an arrow.
 */
export function StepLine({ picture, heading, value, label }: StepLineProps) {
	const styles = stepLine();
	return (
		<span className={styles.root()}>
			<span aria-hidden className={styles.picture()}>
				{picture}
			</span>
			<span aria-hidden className={styles.words()}>
				{heading !== undefined && <span className={styles.heading()}>{heading}</span>}
				<span className={styles.value()}>{value}</span>
			</span>
			<span className="sr-only">{label}</span>
		</span>
	);
}

const stepLine = tv({
	slots: {
		root: "inline-flex items-center gap-2 text-left",
		picture: "grid size-6 shrink-0 place-items-center *:size-full *:object-contain",
		words: "grid leading-[1.15]",
		heading: "text-xs font-semibold text-muted",
		value: "text-sm font-bold whitespace-nowrap tabular-nums",
	},
});
