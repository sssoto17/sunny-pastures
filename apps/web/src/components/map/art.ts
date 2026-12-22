import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * What `measure` finds on the picture of the lot around `place`, in the lot's px (`findArtTop`,
 * `findArtCorner`): measured again whenever the picture's size changes, as its art loads or falls
 * back to the placeholder; `null` until it is drawn. The camera's zoom moves the lot and its
 * picture alike, so it needs no measuring again. `measure` is a module-level function, so the
 * measuring is set up once (#1133, #1275).
 */
export function useLotArt<T>(
	place: RefObject<HTMLSpanElement | null>,
	measure: (lot: DOMRect, lotWidth: number, art: DOMRect) => T | null,
): T | null {
	const [found, setFound] = useState<T | null>(null);
	useLayoutEffect(() => {
		const token = place.current;
		const lot = token?.parentElement ?? null;
		const art = token === null || lot === null ? null : findLotArt(lot, token);
		if (lot === null || art === null) return;

		return followArt(lot, art, measure, setFound);
	}, [place, measure]);
	return found;
}

/** Measures `art` in the box of its `lot` now and whenever its size changes, until it is stopped. */
export function followArt<T>(
	lot: HTMLElement,
	art: HTMLElement,
	measure: (lot: DOMRect, lotWidth: number, art: DOMRect) => T | null,
	onFound: (found: T | null) => void,
): () => void {
	const measureArt = () => {
		onFound(measure(lot.getBoundingClientRect(), lot.offsetWidth, art.getBoundingClientRect()));
	};
	measureArt();
	const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measureArt) : null;
	observer?.observe(art);
	return () => {
		observer?.disconnect();
	};
}

/** The lot's own picture: its first image outside the token, whose fanned pictures are images too. */
function findLotArt(lot: HTMLElement, token: HTMLElement): HTMLImageElement | null {
	return [...lot.querySelectorAll("img")].find((image) => !token.contains(image)) ?? null;
}

/** Moves keyboard focus from the token in `place` to its lot's button, if the token had it. */
export function moveFocusToLot(place: HTMLElement | null): void {
	if (!place?.contains(document.activeElement)) return;

	place.parentElement?.querySelector<HTMLElement>("button")?.focus();
}
