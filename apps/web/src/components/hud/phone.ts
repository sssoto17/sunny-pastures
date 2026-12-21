import { useSyncExternalStore } from "react";

// The `phone` variant's media query (globals.css, LAYOUT; #1177), for the one HUD piece that
// changes its place in the tree, not only its look: the ⓘ (#1230). Keep the two in step.
const phoneQuery =
	"(pointer: coarse) and (max-width: 699px), (pointer: coarse) and (max-height: 499px)";

/**
 * Whether the screen has the phone layout, followed as it turns. Without `matchMedia` (a test's
 * jsdom), the desktop layout. Pattern: an external store over `matchMedia`, so a turn re-renders
 * only the HUD; rejected: two ⓘ, one hidden by CSS at each size, which would open the note twice.
 */
export function useIsPhone(): boolean {
	return useSyncExternalStore(subscribe, readIsPhone, () => false);
}

function readQuery(): MediaQueryList | null {
	return typeof window.matchMedia === "function" ? window.matchMedia(phoneQuery) : null;
}

function readIsPhone(): boolean {
	return readQuery()?.matches ?? false;
}

function subscribe(onChange: () => void): () => void {
	const query = readQuery();
	query?.addEventListener("change", onChange);
	return () => {
		query?.removeEventListener("change", onChange);
	};
}
