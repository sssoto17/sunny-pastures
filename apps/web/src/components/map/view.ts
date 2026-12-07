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

/** The zoom range: the smallest and largest `scale`. */
export const zoomRange = { min: 0.4, max: 3 } as const;
/** What one press of a zoom button or key multiplies the scale by. */
export const zoomStep = 1.25;
/** How far an arrow key pans, in px. */
export const panStep = 60;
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

/** Puts the content point `center` in the middle of a container of `size`, at scale 1. */
export function recentre(size: Point, center: Point): View {
	return { scale: 1, x: size.x / 2 - center.x, y: size.y / 2 - center.y };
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

/** A box's size, in px: the container's, or the world's. */
export interface Size {
	readonly width: number;
	readonly height: number;
}

/**
 * Keeps the camera inside the world (#950, decision 2): the scale is at least
 * `max(zoomRange.min, viewport.width / world.width, viewport.height / world.height)`, so the
 * viewport never outgrows the world, and the pan keeps every edge of the viewport inside it. A
 * scale the clamp changes is changed around the viewport's middle. Called after every camera move
 * and on every resize, so no edge of the world is ever on screen.
 */
export function clampView(view: View, viewport: Size, world: Rect): View {
	const fit = Math.max(viewport.width / world.width, viewport.height / world.height);
	const min = Math.max(zoomRange.min, fit);
	const scale = Math.min(Math.max(zoomRange.max, min), Math.max(min, view.scale));
	// Not through zoomAt, whose range this minimum may exceed on a screen wider than the world.
	const ratio = scale / view.scale;
	const zoomed = {
		x: viewport.width / 2 - (viewport.width / 2 - view.x) * ratio,
		y: viewport.height / 2 - (viewport.height / 2 - view.y) * ratio,
	};
	return {
		scale,
		x: clampTo(zoomed.x, viewport.width - (world.x + world.width) * scale, -world.x * scale),
		y: clampTo(zoomed.y, viewport.height - (world.y + world.height) * scale, -world.y * scale),
	};
}

function clampTo(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function toTransform(view: View): string {
	return `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.scale)})`;
}
