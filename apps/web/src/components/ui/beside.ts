import { useLayoutEffect, useRef, type PointerEvent, type RefObject, type UIEvent } from "react";

interface Size {
	readonly width: number;
	readonly height: number;
}

interface Card extends Size {
	/** Its height as it opened: what grows in it later grows downward, not under the pointer. */
	readonly openHeight: number;
}

/** Between the card and its lot, in px: the Popover's distance from its trigger. */
const gap = 12;
/** The card keeps this far in from the screen's edges, in px: below the HUD's row at the top. */
const margin = { top: 76, side: 16, bottom: 16 } as const;

/**
 * Where a card stands beside its lot (#1359), as its left and top on screen in px: right of the
 * lot, else left of it, else on the roomier side, over the lot as far as it must be. Their middles
 * are level as it opens, and the card always shifts to stay on the screen.
 */
export function placeBeside(
	lot: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
	card: Card,
	screen: Size,
): { readonly left: number; readonly top: number } {
	const onRight = lot.right + gap;
	const onLeft = lot.left - gap - card.width;
	const last = screen.width - margin.side - card.width;
	const isRightRoomier = screen.width - lot.right >= lot.left;
	const isOnRight = onRight <= last || (onLeft < margin.side && isRightRoomier);
	const level = (lot.top + lot.bottom - card.openHeight) / 2;
	return {
		left: Math.max(margin.side, Math.min(last, isOnRight ? onRight : onLeft)),
		top: Math.max(margin.top, Math.min(screen.height - margin.bottom - card.height, level)),
	};
}

/**
 * Keeps `card` beside `anchor`, from before its first paint until it goes: the place is written to
 * the card as the CSS variables `--beside-left` and `--beside-top`, which only the wide layout
 * reads, so the breakpoint stays in CSS (as Flyout's, #1245). Pattern: an effect that reads the
 * lot's box at every frame, since the map moves by a transform, its glide by a transition, and
 * neither tells anyone. Rejected: React Aria's own placement, which measures only on open and on
 * a resize, so the card would stay where the lot was.
 */
export function useBeside(
	card: RefObject<HTMLElement | null>,
	anchor: RefObject<HTMLElement | null> | undefined,
): void {
	useLayoutEffect(() => {
		let frame = 0;
		let last = "";
		let openHeight: number | null = null;
		const follow = () => {
			const lot = anchor?.current ?? null;
			const element = card.current;
			if (lot === null || element === null) return;

			const height = element.offsetHeight;
			openHeight ??= height;
			const size = { width: element.offsetWidth, height, openHeight };
			const screen = { width: window.innerWidth, height: window.innerHeight };
			const { left, top } = placeBeside(lot.getBoundingClientRect(), size, screen);
			const next = `${String(left)} ${String(top)}`;
			if (next !== last) {
				last = next;
				element.style.setProperty("--beside-left", `${String(left)}px`);
				element.style.setProperty("--beside-top", `${String(top)}px`);
			}
			frame = requestAnimationFrame(follow);
		};
		follow();
		return () => {
			cancelAnimationFrame(frame);
		};
	}, [card, anchor]);
}

/**
 * The scrim of a card beside its lot, which lets a drag through to the page behind it (#1359): a
 * plain press on it calls `onPress`, and `data-drag-through` tells what is behind that the drag is
 * its to take. Whoever takes it sends the scrim a `pointercancel`, as to any piece it was pressed
 * on, so the click that ends a drag closes nothing. Rejected: React Aria's own outside press, which
 * stops the press before the page hears it and counts a drag as a press.
 */
export function useDragThrough(onPress: () => void) {
	const isPress = useRef(false);
	return {
		"data-drag-through": "",
		shouldCloseOnInteractOutside: () => false,
		onPointerDown: (event: PointerEvent) => {
			// A press that began in the card, or a second finger, is none on the scrim.
			isPress.current = event.isPrimary && event.target === event.currentTarget;
		},
		onPointerCancel: () => {
			isPress.current = false;
		},
		onClick: (event: UIEvent) => {
			if (isPress.current && event.target === event.currentTarget) onPress();
			isPress.current = false;
		},
	};
}
