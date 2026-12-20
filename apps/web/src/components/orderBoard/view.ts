import { currentContent, type OrderSlot } from "@sunny-pastures/sim";

import { isOrderReady, listNeeds, type FarmStorage } from "@/client/store";
import { capitalise, nameGood, phraseMissing } from "@/components/words";

// The board's derived values (#1217, decided in #1147): each slot as a slip, each good as met or
// missing, and the header's summary, pure, so the tests read them without a layout or a clock. The
// counts are the sim's `take` reading of storage (`listNeeds`), the pay is the order's, and the
// waits are the Level's content (MUST-12: the client never restates a rule).

/** One good on a slip: its picture, its have/need and what its tooltip says. */
export interface SlipGood {
	readonly good: string;
	readonly have: number;
	readonly need: number;
	/** True when storage holds all `need`: drawn whole and ticked; false is faded, have in brick. */
	readonly isMet: boolean;
	/** The tooltip: the good's name when met ("Eggs"), else what the farm lacks ("Missing 2 eggs"). */
	readonly tip: string;
	/** What a screen reader hears on the good: "Missing 2 eggs. Have 1, need 3." */
	readonly label: string;
}

/** A slot on the board, in its own place: slots never move (MUST-04.1). */
export type Slip =
	| {
			readonly kind: "order";
			readonly index: number;
			/** Every good is in store, so `deliver` takes it: a linen slip with a barn red Deliver. */
			readonly isReady: boolean;
			readonly goods: readonly SlipGood[];
			readonly coins: number;
			readonly xp: number;
			/** The slip's name: "Order 2, ready to deliver", or "Order 2". */
			readonly label: string;
	  }
	| { readonly kind: "waiting"; readonly index: number; readonly refillAt: number };

/** Every slot of `board` as a slip, from the predicted farm's storage; null storage holds nothing. */
export function listSlips(
	board: readonly OrderSlot[],
	storage: FarmStorage | null,
): readonly Slip[] {
	return board.map((slot, index) => {
		if (slot.status === "empty") return { kind: "waiting", index, refillAt: slot.refillAt };

		const needs =
			storage === null
				? slot.order.goods.map((good) => ({ ...good, have: 0 }))
				: listNeeds(slot.order, storage);
		const goods = needs.map(({ good, amount, have }) => describeGood(good, have, amount));
		// The sim refuses a delivery only when a good is short (MUST-04.4); the stall's bell reads the
		// same check (#1275).
		const isReady = storage !== null && isOrderReady(slot.order, storage);
		const number = String(index + 1);
		return {
			kind: "order",
			index,
			isReady,
			goods,
			coins: slot.order.coins,
			xp: slot.order.xp,
			label: isReady ? `Order ${number}, ready to deliver` : `Order ${number}`,
		};
	});
}

/** What the header says, before the words: how many are ready, none, or when the next comes. */
export type BoardSummary =
	| { readonly kind: "ready"; readonly count: number }
	| { readonly kind: "none" }
	| { readonly kind: "next"; readonly refillAt: number };

/** The header's summary of `slips`: the ready count, else the next refill when no order is open. */
export function findSummary(slips: readonly Slip[]): BoardSummary {
	const count = slips.filter((slip) => slip.kind === "order" && slip.isReady).length;
	if (count > 0) return { kind: "ready", count };

	const waits = slips.flatMap((slip) => (slip.kind === "waiting" ? [slip.refillAt] : []));
	if (waits.length === slips.length && waits.length > 0) {
		return { kind: "next", refillAt: Math.min(...waits) };
	}
	return { kind: "none" };
}

/** How long a discarded slot waits at `level` before its next order, in ms (MUST-04.5). */
export function findDiscardWait(level: number): number {
	const row = currentContent.levels[Math.max(0, level - 1)] ?? currentContent.levels[0];
	return row.refillSeconds.discarded * 1000;
}

function describeGood(good: string, have: number, need: number): SlipGood {
	const isMet = have >= need;
	const tip = isMet ? capitalise(nameGood(good, 2)) : phraseMissing(good, need - have);
	return {
		good,
		have,
		need,
		isMet,
		tip,
		label: `${tip}. Have ${String(have)}, need ${String(need)}.`,
	};
}
