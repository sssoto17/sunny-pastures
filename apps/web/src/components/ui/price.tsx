import { tv } from "tailwind-variants/lite";

import { Coin } from "./coin";

export interface PriceProps {
	/** Coins. */
	readonly value: number;
	/** A thin line before it, as on a wide button after its words (#1146). @default false */
	readonly isDivided?: boolean;
}

/**
 * A price as the coin and its number, bold and tabular (#1265): after a divider on Storage's wide
 * Upgrade, inline in its question. Hidden from assistive tech, since the button or the question
 * says it in words. Pattern: a presentational atom; rejected: a coin and number styled in each
 * feature.
 */
export function Price({ value, isDivided = false }: PriceProps) {
	const styles = price();
	return (
		<span aria-hidden className={styles.root()}>
			{isDivided && <span data-divider="" className={styles.divider()} />}
			<Coin size="sm" />
			{value}
		</span>
	);
}

const price = tv({
	slots: {
		root: "inline-flex items-center gap-1 font-bold whitespace-nowrap tabular-nums",
		divider: "mr-1 h-5 w-px bg-current opacity-35",
	},
});
