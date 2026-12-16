import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

import { doubleTap, dragThreshold, panBy, zoomAt, type Point, type View } from "./view";

// The pointer gestures (ADR-0010, "Rendering: DOM map"): drag to pan, wheel and pinch to zoom
// around the pointer, and on touch a double tap on the grass (#1177). They only compute the next
// view; the component owns the state. A lot's button keeps its own press from the map, and a ripe
// plot keeps its swipe (`plots/sweep.ts`), so a drag pans from the grass.

type SetView = (update: (view: View) => View) => void;

/** How much a wheel notch zooms: the scale multiplies by `exp(-deltaY * wheelSensitivity)`. */
const wheelSensitivity = 0.0015;

/** Firefox reports wheel notches in lines; this converts them to px. */
const lineHeight = 16;

export interface Gestures {
	onPointerDown(event: PointerEvent<HTMLElement>): void;
	onPointerMove(event: PointerEvent<HTMLElement>): void;
	onPointerUp(event: PointerEvent<HTMLElement>): void;
	onPointerCancel(event: PointerEvent<HTMLElement>): void;
}

/** A pointer that is down: where it was pressed and where it last was. */
interface Down {
	readonly start: Point;
	readonly last: Point;
}

/** A tap that may be the first of a double tap: where, in the container, and when, in ms. */
interface Tap {
	readonly at: Point;
	readonly time: number;
}

/**
 * Wires the wheel (a native, non-passive listener, so the page doesn't scroll) and the pointers.
 * `isDragging` is true only while a drag moves the map, for the closed hand (#1132's Resolution).
 * `onDoubleTap` gets the spot in the container that two taps of a finger on the grass hit.
 */
export function useGestures(
	container: RefObject<HTMLElement | null>,
	setView: SetView,
	onDoubleTap: (at: Point) => void,
): { readonly gestures: Gestures; readonly isDragging: boolean } {
	const pointers = useRef(new Map<number, Down>());
	// Set once a press has moved, by a drag or by a second finger: it is no tap then.
	const hasMoved = useRef(false);
	const lastTap = useRef<Tap | null>(null);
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

	const release = (event: PointerEvent<HTMLElement>) => {
		if (!pointers.current.delete(event.pointerId) || pointers.current.size > 0) return;

		setIsDragging(false);
		const tap = isGrassTap(event, hasMoved.current)
			? { at: relativeTo(event.currentTarget, event), time: event.timeStamp }
			: null;
		if (isDoubleTap(lastTap.current, tap)) {
			lastTap.current = null;
			onDoubleTap(tap.at);
		} else lastTap.current = tap;
	};

	const gestures: Gestures = {
		onPointerDown: (event) => {
			const at = { x: event.clientX, y: event.clientY };
			pointers.current.set(event.pointerId, { start: at, last: at });
			hasMoved.current = pointers.current.size > 1;
		},
		onPointerMove: (event) => {
			const down = pointers.current.get(event.pointerId);
			if (down === undefined) return;

			const next = { x: event.clientX, y: event.clientY };
			const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
			if (other !== undefined) {
				pointers.current.set(event.pointerId, { ...down, last: next });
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
			setIsDragging(true);
			pointers.current.set(event.pointerId, { ...down, last: next });
			setView((view) => panBy(view, next.x - down.last.x, next.y - down.last.y));
		},
		onPointerUp: release,
		onPointerCancel: release,
	};
	return { gestures, isDragging };
}

/** A finger's tap, not a drag or a pinch, on the grass: a tap on a lot is the lot's. */
function isGrassTap(event: PointerEvent<HTMLElement>, hasMoved: boolean): boolean {
	if (hasMoved || event.type !== "pointerup" || event.pointerType !== "touch") return false;

	return event.target instanceof Element && event.target.closest("button") === null;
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
