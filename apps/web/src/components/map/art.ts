import { useLayoutEffect, useState, type RefObject } from "react";

import { findPicturePart } from "./decorations";
import { findFootprintBox, type Lot } from "./lots";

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
		const art = lot === null ? null : findLotArt(lot);
		if (lot === null || art === null) return;

		return followArt(lot, art, measure, setFound);
	}, [place, measure]);
	return found;
}

/**
 * How far below the top of `lot`'s box its picture part starts, in the lot's px, as `findArtTop` says
 * for a picture in the lot's button (#1133, #1497); null for a lot with none, or until it is drawn.
 * From its laid-out height, not its box on screen, which is smaller while a bought part pops in.
 */
export function usePartTop(lot: Lot): number | null {
	const [top, setTop] = useState<number | null>(null);
	useLayoutEffect(() => {
		const part = findPicturePart(lot);
		const art = part === null ? null : findDrawnPart(part.key);
		if (part === null || art === null) return;

		const base = part.y - findFootprintBox(lot).y;
		return followSize(art, () => {
			setTop(art.offsetHeight === 0 ? null : base - art.offsetHeight * part.scale);
		});
	}, [lot]);
	return top;
}

/** The scenery's picture of the part `key`, outside its lot's button; null while it draws none. */
export function findDrawnPart(key: string): HTMLElement | null {
	return document.querySelector<HTMLElement>(`[data-decoration="${key}"]`);
}

/** Measures `art` in the box of its `lot` now and whenever its size changes, until it is stopped. */
export function followArt<T>(
	lot: HTMLElement,
	art: HTMLElement,
	measure: (lot: DOMRect, lotWidth: number, art: DOMRect) => T | null,
	onFound: (found: T | null) => void,
): () => void {
	return followSize(art, () => {
		onFound(measure(lot.getBoundingClientRect(), lot.offsetWidth, art.getBoundingClientRect()));
	});
}

/** Calls `onSize` now and whenever `art`'s laid-out size changes, until it is stopped. */
function followSize(art: HTMLElement, onSize: () => void): () => void {
	onSize();
	const observer = typeof ResizeObserver === "function" ? new ResizeObserver(onSize) : null;
	observer?.observe(art);
	return () => {
		observer?.disconnect();
	};
}

/**
 * The lot's own picture, in the button that holds its tile; null for a composed pen, which has none.
 * The token's pictures, the animals' and the feed bubble's are images in the lot's box too.
 */
function findLotArt(lot: HTMLElement): HTMLImageElement | null {
	return lot.querySelector("[data-lot-tile]")?.closest("button")?.querySelector("img") ?? null;
}

/** Moves keyboard focus from the token in `place` to its lot's button, if the token had it. */
export function moveFocusToLot(place: HTMLElement | null): void {
	if (!place?.contains(document.activeElement)) return;

	place.parentElement?.querySelector<HTMLElement>("button")?.focus();
}
