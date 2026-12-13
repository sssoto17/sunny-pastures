"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { StoreApi } from "zustand/vanilla";

import { selectIsReconnecting, type FarmStore } from "../index";

// CONTEXT: how components reach the store (#1002, decision 2). `Game` provides it; a component
// reads through `useFarm` and writes through the named actions in the state, so `setState` is
// never in a component's hands. Pattern: provider + facade. Rejected: a module singleton, shared
// across tests and server requests, and the store as a prop, drilled and open to any write.

const farmContext = createContext<StoreApi<FarmStore> | null>(null);

export interface FarmProviderProps {
	/** The farm store of the game below it. */
	readonly value: StoreApi<FarmStore>;
	readonly children: ReactNode;
}

/** Provides `value` to every `useFarm` below it. `Game` provides one; a test may provide its own. */
export function FarmProvider({ value, children }: FarmProviderProps) {
	return <farmContext.Provider value={value}>{children}</farmContext.Provider>;
}

/** The store a `FarmProvider` above provides, or null: `Game` uses a test's, or builds its own. */
export function useProvidedFarm(): StoreApi<FarmStore> | null {
	return useContext(farmContext);
}

/** The slice `selector` reads from the provided store; re-renders when it changes (`Object.is`). */
export function useFarm<T>(selector: (store: FarmStore) => T): T {
	return useStore(useFarmStore(), selector);
}

/**
 * `useFarm` for a selector that builds a new object each call: re-renders only when one of its
 * fields changes (a shallow compare).
 */
export function useFarmShallow<T extends object>(selector: (store: FarmStore) => T): T {
	return useStore(useFarmStore(), useShallow(selector));
}

/**
 * Calls `listener` with the state now and on every change, outside a render, so two changes
 * between renders are both heard (#600). Keep `listener` stable: a new one subscribes again.
 */
export function useFarmListener(listener: (store: FarmStore) => void): void {
	const store = useFarmStore();
	useEffect(() => {
		listener(store.getState());
		return store.subscribe(listener);
	}, [store, listener]);
}

/**
 * What a lot's popover or dialog reads to show its state and act: the predicted farm (null until it
 * loads), the clock, whether actions are off while the game reconnects (MUST-12.5), and `act`.
 * Mount it only in open content: it reads the clock, so it re-renders every tick.
 */
export function useFarmPlay() {
	return {
		farm: useFarm((s) => s.predicted),
		now: useFarm((s) => s.now),
		isReconnecting: useFarm(selectIsReconnecting),
		act: useFarm((s) => s.act),
	};
}

function useFarmStore(): StoreApi<FarmStore> {
	const store = useContext(farmContext);
	if (store === null) throw new Error("useFarm needs a FarmProvider above it: Game provides one.");

	return store;
}
