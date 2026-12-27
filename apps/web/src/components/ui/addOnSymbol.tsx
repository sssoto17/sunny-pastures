import { HandCoins, Repeat } from "lucide-react";

import type { AddOn } from "@sunny-pastures/sim";

const symbols = {
	loop: <Repeat aria-hidden size={32} />,
	collector: <HandCoins aria-hidden size={32} />,
} as const satisfies Record<AddOn, unknown>;

export interface AddOnSymbolProps {
	readonly addOn: AddOn;
}

/**
 * An add-on's icon, 32 px, hidden from assistive tech: the facility panel's add-on tiles (#1144)
 * and the XP card's unlocks (#1177) draw the same one. Pattern: a presentational atom, a lookup.
 */
export function AddOnSymbol({ addOn }: AddOnSymbolProps) {
	return symbols[addOn];
}
