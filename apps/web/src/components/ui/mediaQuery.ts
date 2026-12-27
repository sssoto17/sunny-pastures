import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether the screen matches `query`, followed as it changes. Without `matchMedia` (a test's
 * jsdom), false. Pattern: an external store over `matchMedia`, so only its reader renders again;
 * rejected: a layout measured in an effect, which would draw the wrong one first.
 */
export function useMediaQuery(query: string): boolean {
	const subscribe = useCallback(
		(onChange: () => void) => {
			const list = readList(query);
			list?.addEventListener("change", onChange);
			return () => {
				list?.removeEventListener("change", onChange);
			};
		},
		[query],
	);
	return useSyncExternalStore(
		subscribe,
		() => readList(query)?.matches ?? false,
		() => false,
	);
}

function readList(query: string): MediaQueryList | null {
	return typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
}
