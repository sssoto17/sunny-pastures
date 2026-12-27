"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

// LAYOUT: what one feature's box means for another's, shared through `Game` (#1002, Q8; #1017).
// The HUD publishes the box it covers; the map frames and clamps its camera in what is left.
// Pattern: provider + facade, as the farm store's context. Rejected: CSS variables on `<html>`
// and a window event, which coupled the two features through globals.

/**
 * The part of the screen the HUD covers, in px in from each edge (#612): the top row everywhere,
 * the rail on the right on a phone and the row along the bottom on a desktop (#1177).
 */
export interface HudInset {
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
	readonly left: number;
}

const insetContext = createContext<HudInset | null>(null);
const publishContext = createContext<((inset: HudInset) => void) | null>(null);

/** Holds the HUD's inset for the game below it. `Game` provides one. */
export function LayoutProvider({ children }: { readonly children: ReactNode }) {
	const [inset, setInset] = useState<HudInset | null>(null);
	// Stable, so the HUD measures once per mount; the same box keeps the same object, so a resize
	// that moves nothing re-renders no reader.
	const publish = useCallback((next: HudInset) => {
		setInset((last) =>
			last !== null &&
			last.top === next.top &&
			last.right === next.right &&
			last.bottom === next.bottom &&
			last.left === next.left
				? last
				: next,
		);
	}, []);
	return (
		<publishContext.Provider value={publish}>
			<insetContext.Provider value={inset}>{children}</insetContext.Provider>
		</publishContext.Provider>
	);
}

/** The HUD's inset, or null until the HUD first publishes one (or with no provider above). */
export function useHudInset(): HudInset | null {
	return useContext(insetContext);
}

/**
 * Publishes the HUD's inset: a stable function, or null with no provider above (a feature tested
 * alone has no layout to publish to).
 */
export function usePublishHudInset(): ((inset: HudInset) => void) | null {
	return useContext(publishContext);
}
