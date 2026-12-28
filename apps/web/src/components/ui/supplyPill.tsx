import type { ReactNode } from "react";

import { loopPill } from "./loopPill";

export interface SupplyPillProps {
	/** What it holds, in a sentence, for assistive tech, which hears it in the pictures' place. */
	readonly label: string;
	/** The piece that holds the supply, in the disc: 32 px. */
	readonly picture: ReactNode;
	/** The good it holds: a `GoodPicture`, drawn at 24 px. */
	readonly good: ReactNode;
	readonly have: number;
	readonly capacity: number;
}

/**
 * What a piece has in store, in a hover card's body (#1558): the Loop's pill (#1144) with no loop
 * mark, so a pen's trough stands beside a facility's queue and Loop at the same size and weight.
 * Pattern: a presentational atom on the LoopPill's own styles, so the two can't drift apart.
 * Rejected: a Meter under the head's line (#1550), which crowded the words and left the disc
 * heavier than the rest of the card (admin, 28 Dec 2026).
 */
export function SupplyPill({ label, picture, good, have, capacity }: SupplyPillProps) {
	const styles = loopPill({ isStopped: false, isRaised: false });
	return (
		<div className={styles.root()}>
			<span className="sr-only">{label}</span>
			<span aria-hidden className={styles.disc()}>
				{picture}
			</span>
			<span aria-hidden className={styles.need()}>
				{good}
				<b>{have}</b>
				<span className="text-muted">/ {capacity}</span>
			</span>
		</div>
	);
}
