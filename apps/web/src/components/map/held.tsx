import { createContext, useContext, useMemo, type ReactNode } from "react";

import { useFarmShallow } from "@/client/store/context";

import { selectLotLook, type Lot, type LotLook } from "./lots";

const heldLevelContext = createContext<number | null>(null);

export interface HeldLevelProps {
	/** The Level whose lots for sale show, while a new Level is announced; null shows the farm's own. */
	readonly level: number | null;
	readonly children: ReactNode;
}

/**
 * Holds the lots of the map inside it at a Level (#1486). Pattern: a context private to the map, since the lots
 * and their outlines read it far below the game, which knows the Level. Rejected: a prop through
 * every layer between.
 */
export function HeldLevel({ level, children }: HeldLevelProps) {
	return <heldLevelContext.Provider value={level}>{children}</heldLevelContext.Provider>;
}

/** What `lot` looks like now, read from the store, re-rendering only when that changes. */
export function useLotLook(lot: Lot): LotLook {
	const heldLevel = useContext(heldLevelContext);
	return useFarmShallow(useMemo(() => selectLotLook(lot, heldLevel), [lot, heldLevel]));
}
