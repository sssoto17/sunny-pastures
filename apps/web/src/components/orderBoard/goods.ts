import type { OrderSlot } from "@sunny-pastures/sim";

import { listNeeds, type FarmStorage, type GoodNeed } from "@/client/store";
import { joinWords, nameGood } from "@/components/words";

// What the board says about an order's goods, from the predicted farm's storage. Derived on every
// render, never stored (ADR-0010, section 4).

/**
 * How many open orders the farm holds every good for: the ones `deliver` would accept, since the
 * sim refuses a delivery only when a good is short (MUST-04.4).
 */
export function countDeliverable(board: readonly OrderSlot[], storage: FarmStorage | null): number {
	if (storage === null) return 0;

	return board.filter(
		(slot) => slot.status === "open" && findShortfall(listNeeds(slot.order, storage)) === null,
	).length;
}

/** Why the order can't be delivered, as a sentence a player reads; null when it can. */
export function findShortfall(needs: readonly GoodNeed[]): string | null {
	const missing = needs.flatMap((need) => {
		const short = need.amount - need.have;
		return short > 0 ? [`${String(short)} more ${nameGood(need.good, short)}`] : [];
	});
	if (missing.length === 0) return null;

	return `You need ${joinWords(missing)} to deliver this order.`;
}
