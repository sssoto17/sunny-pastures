import type { ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

import { bump, hudPiece, hudPill } from "./shared";

export interface TallyProps {
	/** The count in words, for assistive tech ("1,234 coins"). */
	label: string;
	/** The count as shown on the pill ("1,234"), hidden from assistive tech. */
	value: string;
	/** The picture standing on the pill's left end, hidden from assistive tech. */
	icon: ReactNode;
	/** Bumps the pill once each time it changes, as a count-up passes a number (#1054). */
	bumpKey?: string | null;
}

/**
 * A count on a HUD pill (#907), with its picture standing bare on the pill's rim, as a piece would,
 * so it needs no token ring (#1016: the coin meter's look, moved out of the HUD). Pattern: a
 * presentational atom sharing the Level meter's pill; rejected: a `Meter` variant, since a count
 * has no maximum and isn't a meter.
 */
export function Tally({ label, value, icon, bumpKey = null }: TallyProps) {
	const styles = tally({ isBumping: bumpKey !== null });
	return (
		<p className={styles.root()}>
			<span aria-hidden className={styles.icon()}>
				{icon}
			</span>
			{/* A new key remounts the pill, which plays the bump again. */}
			<span key={bumpKey ?? "rest"} className={styles.pill()}>
				<span className="sr-only">{label}</span>
				<span aria-hidden>{value}</span>
			</span>
		</p>
	);
}

const tally = tv({
	slots: {
		root: "flex min-w-0 items-center",
		// The warm brown of DESIGN.md's shadows, as a drop shadow that follows the picture's outline.
		icon: `${hudPiece} drop-shadow-[0_2px_3px_rgb(60_40_20/0.2)]`,
		// Slimmer than the Level meter's pill, so the count takes no width from the player panel
		// beside it on a phone (#1176); the coin keeps its size and place.
		pill: `${hudPill} -ml-6 h-9 justify-end pr-3 pl-7 font-display text-lg leading-none font-semibold tabular-nums`,
	},
	variants: { isBumping: { true: { pill: bump }, false: {} } },
});
