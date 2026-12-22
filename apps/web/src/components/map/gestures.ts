import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

import { doubleTap, dragThreshold, panBy, zoomAt, type Point, type View } from "./view";

// The pointer gestures (ADR-0010, "Rendering: DOM map"): drag to pan, wheel and pinch to zoom
// around the pointer, and on touch a double tap on the grass (#1177). They only compute the next
// view; the component owns the state. A drag pans from a piece too, heard in the capture phase
// (#1206); a `data-keeps-press` box keeps its presses: a ripe plot's swipe, the zoom tray.

type SetView = (update: (view: View) => View) => void;

/** How much a wheel notch zooms: the scale multiplies by `exp(-deltaY * wheelSensitivity)`. */
const wheelSensitivity = 0.0015;

/** Firefox reports wheel notches in lines; this converts them to px. */
const lineHeight = 16;

export interface Gestures {
	onPointerDownCapture(event: PointerEvent<HTMLElement>): void;
	onPointerMoveCapture(event: PointerEvent<HTMLElement>): void;
	onPointerUpCapture(event: PointerEvent<HTMLElement>): void;
	onPointerCancelCapture(event: PointerEvent<HTMLElement>): void;
}

/** A pointer that is down: where it was pressed, where it last was, and what it pressed. */
interface Down {
	readonly start: Point;
	readonly last: Point;
	/** The element the press began on, whose own press a drag cancels. */
	readonly target: Element;
}

type MapPress = PointerEvent<HTMLElement> & { readonly target: Element };

/** A tap that may be the first of a double tap: where, in the container, and when, in ms. */
interface Tap {
	readonly at: Point;
	readonly time: number;
}

/** What the player does on the map by pointer, besides moving it. */
interface TapHandlers {
	/** A tap by any pointer, on the grass or on what stands on it, as it lifts. */
	readonly onTap: (isOnGrass: boolean) => void;
	/** Two taps of a finger on the grass, at a spot in the container. */
	readonly onDoubleTap: (at: Point) => void;
}

/**
 * Wires the wheel (a native, non-passive listener, so the page doesn't scroll) and the pointers.
 * `isDragging` is true only while a drag moves the map, for the closed hand (#1132's Resolution).
 */
export function useGestures(
	container: RefObject<HTMLElement | null>,
	setView: SetView,
	{ onTap, onDoubleTap }: TapHandlers,
): { readonly gestures: Gestures; readonly isDragging: boolean } {
	const pointers = useRef(new Map<number, Down>());
	// Set once a press has moved, by a drag or by a second finger: it is no tap then.
	const hasMoved = useRef(false);
	const lastTap = useRef<Tap | null>(null);
	// The pointers whose piece's press is cancelled, and whether the map is sending that cancel.
	const cancelled = useRef(new Set<number>());
	const isCancelling = useRef(false);
	const [isDragging, setIsDragging] = useState(false);

	useEffect(() => {
		const element = container.current;
		if (element === null) return;

		const handleWheel = (event: WheelEvent) => {
			event.preventDefault();
			const around = relativeTo(element, event);
			const pixels =
				event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? lineHeight : 1);
			setView((view) => zoomAt(view, Math.exp(-pixels * wheelSensitivity), around));
		};
		element.addEventListener("wheel", handleWheel, { passive: false });
		return () => {
			element.removeEventListener("wheel", handleWheel);
		};
	}, [container, setView]);

	// A drag or a pinch is no tap: once per pointer, the piece pressed hears a `pointercancel`, which
	// ends React Aria's press with no `onPress` (and a facility's long press and hover card).
	const cancelPresses = () => {
		for (const [id, down] of pointers.current) {
			if (cancelled.current.has(id)) continue;

			cancelled.current.add(id);
			const target = down.target.isConnected ? down.target : document;
			isCancelling.current = true;
			try {
				target.dispatchEvent(
					new globalThis.PointerEvent("pointercancel", { pointerId: id, bubbles: true }),
				);
			} finally {
				isCancelling.current = false;
			}
		}
	};

	const release = (event: PointerEvent<HTMLElement>) => {
		if (isCancelling.current || !pointers.current.has(event.pointerId)) return;

		// Before the piece's own press hears the release, so a drag that ends on it opens nothing.
		if (hasMoved.current) cancelPresses();
		pointers.current.delete(event.pointerId);
		cancelled.current.delete(event.pointerId);
		if (pointers.current.size > 0) return;

		setIsDragging(false);
		const isTap = !hasMoved.current && event.type === "pointerup" && event.button === 0;
		const isOnGrass = isTap && isGrass(event.target);
		if (isTap) onTap(isOnGrass);
		const tap =
			isOnGrass && event.pointerType === "touch"
				? { at: relativeTo(event.currentTarget, event), time: event.timeStamp }
				: null;
		if (isDoubleTap(lastTap.current, tap)) {
			lastTap.current = null;
			onDoubleTap(tap.at);
		} else lastTap.current = tap;
	};

	const gestures: Gestures = {
		onPointerDownCapture: (event) => {
			if (!isMapPress(event)) return;

			// A primary press has no other down: one still held lifted off the map, over the HUD.
			if (event.isPrimary) pointers.current.clear();
			// A second finger makes the first one's press a pinch.
			cancelPresses();
			const at = { x: event.clientX, y: event.clientY };
			pointers.current.set(event.pointerId, { start: at, last: at, target: event.target });
			hasMoved.current = pointers.current.size > 1;
		},
		onPointerMoveCapture: (event) => {
			const down = pointers.current.get(event.pointerId);
			if (down === undefined) return;

			const next = { x: event.clientX, y: event.clientY };
			const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
			if (other !== undefined) {
				pointers.current.set(event.pointerId, { ...down, last: next });
				cancelPresses();
				pinch(container.current, setView, { previous: down.last, next, other: other.last });
				return;
			}

			// A press is a drag once it is 4 px from where it was pressed, however slowly it got there.
			const isDrag =
				hasMoved.current ||
				Math.hypot(next.x - down.start.x, next.y - down.start.y) >= dragThreshold;
			if (!isDrag) return;

			// Capture only once the press is a drag, so a plain press still reaches the lot under it.
			if (!hasMoved.current) event.currentTarget.setPointerCapture(event.pointerId);
			hasMoved.current = true;
			cancelPresses();
			setIsDragging(true);
			pointers.current.set(event.pointerId, { ...down, last: next });
			setView((view) => panBy(view, next.x - down.last.x, next.y - down.last.y));
		},
		onPointerUpCapture: release,
		onPointerCancelCapture: release,
	};
	return { gestures, isDragging };
}

/**
 * A press the map follows: on the map's own page, not in a popover portalled from a piece, and not
 * in a box that keeps its presses; or on the scrim beside an open panel, whose press React sends
 * here too, as the panel is a lot's (#1359).
 */
function isMapPress(event: PointerEvent<HTMLElement>): event is MapPress {
	const { target } = event;
	if (!(target instanceof Element)) return false;

	if (target.matches("[data-drag-through]")) return !isSheetWidth();

	return event.currentTarget.contains(target) && target.closest("[data-keeps-press]") === null;
}

/** Below Tailwind's `sm`, where a panel is a sheet, whose scrim keeps its presses (#1359). */
function isSheetWidth(): boolean {
	return typeof window.matchMedia === "function" && window.matchMedia("(width < 40rem)").matches;
}

/** Whether a tap on `target` is the grass's: a lot's button takes its own, as `data-takes-press` does. */
function isGrass(target: EventTarget): boolean {
	return target instanceof Element && target.closest("button, [data-takes-press]") === null;
}

/** Whether `tap` comes soon enough and near enough after `last` to make a double tap. */
function isDoubleTap(last: Tap | null, tap: Tap | null): tap is Tap {
	if (last === null || tap === null) return false;

	const gap = Math.hypot(tap.at.x - last.at.x, tap.at.y - last.at.y);
	return tap.time - last.time < doubleTap.ms && gap < doubleTap.px;
}

interface PinchMove {
	readonly previous: Point;
	readonly next: Point;
	/** The other finger, which stayed where it was. */
	readonly other: Point;
}

/** Zooms by the change in the fingers' distance, around their midpoint. */
function pinch(element: HTMLElement | null, setView: SetView, move: PinchMove): void {
	if (element === null) return;

	const before = Math.hypot(move.previous.x - move.other.x, move.previous.y - move.other.y);
	const after = Math.hypot(move.next.x - move.other.x, move.next.y - move.other.y);
	if (before === 0) return;

	const middle = { x: (move.next.x + move.other.x) / 2, y: (move.next.y + move.other.y) / 2 };
	const around = relativeTo(element, { clientX: middle.x, clientY: middle.y });
	setView((view) => zoomAt(view, after / before, around));
}

/** A client point as a point in `element`. */
function relativeTo(
	element: HTMLElement,
	client: { readonly clientX: number; readonly clientY: number },
): Point {
	const rect = element.getBoundingClientRect();
	return { x: client.clientX - rect.left, y: client.clientY - rect.top };
}
