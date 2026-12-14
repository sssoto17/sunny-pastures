// The map's camera (ADR-0010, "Rendering: DOM map"): a pan and a scale applied to the map's
// content as one CSS transform. Pure functions, so the gestures and the keys share one rule.

import type { Rect } from "./world";

/** Where the content's origin sits in the container, in px, and how large the content is drawn. */
export interface View {
	readonly x: number;
	readonly y: number;
	readonly scale: number;
}

export interface Point {
	readonly x: number;
	readonly y: number;
}

/**
 * The zoom range: the smallest and largest `scale`. At the smallest a plot's diamond is still 77 ×
 * 44 px, so every plot's tap area is at least 44 × 44 CSS px at every zoom (#1091, WCAG 2.5.5):
 * `tileSize.height × min ≥ 44`.
 */
export const zoomRange = { min: 0.6, max: 3 } as const;
/** What one press of a zoom button or key multiplies the scale by. */
export const zoomStep = 1.25;
/** How far an arrow key pans, in px. */
export const panStep = 60;
/**
 * How much of the visible part's tighter side the starting lots fill in the first view (#1039):
 * one `zoomStep` in from 0.7, after the admin's checks on staging (#1080, #1084). On a phone held
 * upright the world's own fit (`clampView`) sets the floor.
 */
export const startingFill = 0.875;
/** How far a pointer travels before a press becomes a drag, in px. */
export const dragThreshold = 4;

function clampScale(scale: number): number {
	return Math.min(zoomRange.max, Math.max(zoomRange.min, scale));
}

export function panBy(view: View, dx: number, dy: number): View {
	return { ...view, x: view.x + dx, y: view.y + dy };
}

/** Scales by `factor` (clamped) so the content under `around`, a point in the container, stays put. */
export function zoomAt(view: View, factor: number, around: Point): View {
	const scale = clampScale(view.scale * factor);
	const ratio = scale / view.scale;
	return {
		scale,
		x: around.x - (around.x - view.x) * ratio,
		y: around.y - (around.y - view.y) * ratio,
	};
}

/** The part of the container the map is seen through, in px: what the HUD leaves visible (#612). */
export interface Visible {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** The middle of the visible part, where the camera centres things. */
export function middleOf(visible: Visible): Point {
	return { x: (visible.left + visible.right) / 2, y: (visible.top + visible.bottom) / 2 };
}

/**
 * Scales and pans so the content rectangle `frame` fills `fill` of the visible part's tighter side,
 * centred in it, within `zoomRange`: the zoom follows the screen's size (#1039). While the map has
 * no area yet, it frames at scale 1.
 */
export function frameRect(frame: Rect, visible: Visible, fill: number): View {
	const width = visible.right - visible.left;
	const height = visible.bottom - visible.top;
	const isEmpty = width <= 0 || height <= 0;
	const scale = isEmpty
		? 1
		: clampScale(fill * Math.min(width / frame.width, height / frame.height));
	const middle = middleOf(visible);
	return {
		scale,
		x: middle.x - (frame.x + frame.width / 2) * scale,
		y: middle.y - (frame.y + frame.height / 2) * scale,
	};
}

/**
 * Pans so the content point `point` sits in the middle of `visible`, unless it is already at least
 * `margin` px inside it: a lot that gets keyboard focus is never left under the HUD (WCAG 2.4.11).
 */
export function bringIntoView(view: View, point: Point, visible: Visible, margin: number): View {
	const x = view.x + point.x * view.scale;
	const y = view.y + point.y * view.scale;
	// A map not laid out yet (no area) has nothing to bring a point into.
	const isEmpty = visible.right <= visible.left || visible.bottom <= visible.top;
	if (isEmpty) return view;

	const isInside =
		x >= visible.left + margin &&
		x <= visible.right - margin &&
		y >= visible.top + margin &&
		y <= visible.bottom - margin;
	if (isInside) return view;

	const middle = middleOf(visible);
	return {
		scale: view.scale,
		x: middle.x - point.x * view.scale,
		y: middle.y - point.y * view.scale,
	};
}

/**
 * Keeps the camera inside the world (#950, decision 2): the scale is at least
 * `max(zoomRange.min, visible width / world.width, visible height / world.height)`, so the visible
 * part never outgrows the world, and the pan keeps every edge of `visible` inside it. A scale the
 * clamp changes is changed around the visible middle. Called after every camera move, on every
 * resize and whenever the HUD's box changes. It holds the part the HUD leaves visible, not the
 * whole container, so a lot at the world's edge can still be brought out from under the HUD (WCAG
 * 2.4.11); behind the HUD, past the world's edge, the ground still shows, drawn `findBleed` px
 * wider than the world (#1038).
 */
export function clampView(view: View, visible: Visible, world: Rect): View {
	const width = visible.right - visible.left;
	const height = visible.bottom - visible.top;
	const fit = Math.max(width / world.width, height / world.height);
	const min = Math.max(zoomRange.min, fit);
	const scale = Math.min(Math.max(zoomRange.max, min), Math.max(min, view.scale));
	// Not through zoomAt, whose range this minimum may exceed on a screen wider than the world.
	const ratio = scale / view.scale;
	const middle = middleOf(visible);
	const zoomed = {
		x: middle.x - (middle.x - view.x) * ratio,
		y: middle.y - (middle.y - view.y) * ratio,
	};
	return {
		scale,
		x: clampTo(
			zoomed.x,
			visible.right - (world.x + world.width) * scale,
			visible.left - world.x * scale,
		),
		y: clampTo(
			zoomed.y,
			visible.bottom - (world.y + world.height) * scale,
			visible.top - world.y * scale,
		),
	};
}

/**
 * How far past the world's edge `clampView` lets the container show, in content px at the view's
 * scale: the HUD's top or left inset, whichever is wider, since the clamp holds only the visible
 * part inside the world. The ground is drawn this much wider, so no edge shows behind the HUD
 * (#1038).
 */
export function findBleed(view: View, visible: Visible): number {
	return Math.max(0, visible.top, visible.left) / view.scale;
}

/** The content point under `point`, a point in the container's px: undoes the pan and the zoom. */
export function fromScreen(view: View, point: Point): Point {
	return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale };
}

/** A box as measured on screen (`getBoundingClientRect`), the camera's scale included. */
export interface ScreenBox {
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/**
 * How far below the top of a lot's box its `art` starts, in the lot's own px, before the camera's
 * scale; negative where the art stands above the box, as a building does (#1133). Both boxes are
 * measured on screen, so the scale is undone by the lot's drawn width over `lotWidth`, its laid-out
 * one, and the answer holds at every zoom. `null` until both are drawn.
 */
export function findArtTop(lot: ScreenBox, lotWidth: number, art: ScreenBox): number | null {
	if (lot.width === 0 || lotWidth === 0 || art.height === 0) return null;

	return ((art.top - lot.top) * lotWidth) / lot.width;
}

function clampTo(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function toTransform(view: View): string {
	return `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.scale)})`;
}
