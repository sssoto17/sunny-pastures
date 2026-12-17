import type { GoodNeed } from "@/client/store";
import { joinWords, nameGood } from "@/components/words";

// What the board says about an order's goods, from the predicted farm's storage. Derived on every
// render, never stored (ADR-0010, section 4).

/** Why the order can't be delivered, as a sentence a player reads; null when it can. */
export function findShortfall(needs: readonly GoodNeed[]): string | null {
	const missing = needs.flatMap((need) => {
		const short = need.amount - need.have;
		return short > 0 ? [`${String(short)} more ${nameGood(need.good, short)}`] : [];
	});
	if (missing.length === 0) return null;

	return `You need ${joinWords(missing)} to deliver this order.`;
}
