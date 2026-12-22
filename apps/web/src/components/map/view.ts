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
 * upright `zoomRange.min` sets the floor (#1040).
 */
export const startingFill = 0.875;
/** How far a pointer travels from where it was pressed before the press becomes a drag, in px. */
export const dragThreshold = 4;
/**
 * A double tap on the grass (#1132's Resolution; #1177): two taps within 350 ms and 30 px bring
 * the spot to the middle, 1.6 times closer; past twice the starting view's scale, back to it.
 */
export const doubleTap = { ms: 350, px: 30, factor: 1.6, backPast: 2 } as const;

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

/** Zooms by `factor` around `point`, then pans so the content there sits on `middle`. */
export function zoomToMiddle(view: View, factor: number, point: Point, middle: Point): View {
	return panBy(zoomAt(view, factor, point), middle.x - point.x, middle.y - point.y);
}

/**
 * The view after a double tap at `point` (#1177): the spot in the visible part's middle,
 * `doubleTap.factor` times closer; or, past `doubleTap.backPast` times the starting view's scale,
 * the starting view.
 */
export function findDoubleTapView(
	view: View,
	point: Point,
	visible: Visible,
	starting: View,
): View {
	if (view.scale > starting.scale * doubleTap.backPast) return starting;

	return zoomToMiddle(view, doubleTap.factor, point, middleOf(visible));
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
 * How far down the visible part a lot's offer puts the lot's middle (#1240's Resolution): the
 * offer opens downward under the lot, so the lot stays in view above it.
 */
export const offerDown = 0.3;

/**
 * Pans, at its zoom, so the content point `point` sits centred across `visible` and `down` of the
 * way down it (0 its top, 1 its bottom). It doesn't clamp: a lot's offer pans past the clamp, and
 * the next move clamps again (#1288).
 */
export function placeAt(view: View, point: Point, visible: Visible, down: number): View {
	return {
		scale: view.scale,
		x: (visible.left + visible.right) / 2 - point.x * view.scale,
		y: visible.top + (visible.bottom - visible.top) * down - point.y * view.scale,
	};
}

/**
 * Keeps the camera on the world (#950, decision 2; #1040): the scale is at least the one at which
 * the whole world fits the visible part, and never under `zoomRange.min`. Along a side where the
 * world is larger than `visible`, the pan keeps the visible part inside it; where it is smaller,
 * the world is centred and the ground fills the rest (`findBleed`). A scale the clamp changes is
 * changed around the visible middle. Called after every camera move, on every resize and whenever
 * the HUD's box changes. It holds the part the HUD leaves visible, not the whole container, so a
 * lot at the world's edge can still be brought out from under the HUD (WCAG 2.4.11).
 * Rejected (#1040): a scale at which the world fills the visible part, which on a wide screen kept
 * the player from zooming out to the whole farm.
 */
export function clampView(view: View, visible: Visible, world: Rect): View {
	const width = visible.right - visible.left;
	const height = visible.bottom - visible.top;
	const fit = Math.min(width / world.width, height / world.height);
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
		x: clampOrCentre(
			zoomed.x,
			visible.right - (world.x + world.width) * scale,
			visible.left - world.x * scale,
		),
		y: clampOrCentre(
			zoomed.y,
			visible.bottom - (world.y + world.height) * scale,
			visible.top - world.y * scale,
		),
	};
}

/**
 * How far past the world's edge the container shows at a clamped view, in content px at its scale:
 * behind the HUD, on whichever side it covers (#1038, #1177), and beside a world smaller than the
 * visible part, half of what is left over (#1040). The ground is drawn this much wider, so no edge
 * shows. `size` is the container's; left out, the visible part reaches its right and bottom edges.
 */
export function findBleed(
	view: View,
	visible: Visible,
	world: Rect,
	size: { readonly width: number; readonly height: number } = {
		width: visible.right,
		height: visible.bottom,
	},
): number {
	const spare = {
		x: Math.max(0, (visible.right - visible.left - world.width * view.scale) / 2),
		y: Math.max(0, (visible.bottom - visible.top - world.height * view.scale) / 2),
	};
	const sides = [
		visible.left + spare.x,
		visible.top + spare.y,
		size.width - visible.right + spare.x,
		size.height - visible.bottom + spare.y,
	];
	return Math.max(0, ...sides) / view.scale;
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

/** A box as measured on screen, with its left edge too. */
export interface ScreenRect extends ScreenBox {
	readonly left: number;
}

/**
 * Where the stall's bell sits on its lot's `art` (#1275, decided in #1231): 0.1 of the art's width
 * in from its left edge and 0.25 of its height down from its top, in the lot's own px, as
 * `findArtTop` measures, so it holds at every zoom. `null` until both are drawn.
 */
export function findArtCorner(lot: ScreenRect, lotWidth: number, art: ScreenRect): Point | null {
	const top = findArtTop(lot, lotWidth, art);
	if (top === null) return null;

	const toLot = lotWidth / lot.width;
	return {
		x: (art.left - lot.left + art.width * cornerIn.x) * toLot,
		y: top + art.height * cornerIn.y * toLot,
	};
}

/** The bell's place as ratios of the art's width and height (#1231). */
const cornerIn = { x: 0.1, y: 0.25 } as const;

/** `value` within `min..max`; the middle of the two where the world leaves no such range (#1040). */
function clampOrCentre(value: number, min: number, max: number): number {
	return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value));
}

export function toTransform(view: View): string {
	return `translate(${String(view.x)}px, ${String(view.y)}px) scale(${String(view.scale)})`;
}

/**
 * How far past the world's edge a container of `size` shows at any view, clamped or not, in content
 * px at its scale: what an unclamped glide needs the ground to reach (#1263).
 */
export function findOpenBleed(
	view: View,
	world: Rect,
	size: { width: number; height: number },
): number {
	const left = view.x + world.x * view.scale;
	const top = view.y + world.y * view.scale;
	const right = size.width - (view.x + (world.x + world.width) * view.scale);
	const bottom = size.height - (view.y + (world.y + world.height) * view.scale);
	return Math.max(0, left, top, right, bottom) / view.scale;
}

/** The view at `view`'s zoom that puts content point `point` at container point `target`. */
export function centreOn(view: View, point: Point, target: Point): View {
	return {
		scale: view.scale,
		x: target.x - point.x * view.scale,
		y: target.y - point.y * view.scale,
	};
}

/** What a panel takes beside its lot on a desktop: its 400 px and 16 px to the screen's edge. */
const panelWidth = 416;

/**
 * Where a glide puts what it brings (#1263; prototype `motion.json`, "map-pan"): on a desktop the
 * middle of what the panel, which opens on the lot's right (#1359), leaves of the map; on a phone
 * the top middle, a third of the way down, clear of the sheet. `size` is the container's size on screen.
 */
export function findGlideTarget(size: { width: number; height: number }, isPhone: boolean): Point {
	return isPhone
		? { x: size.width / 2, y: size.height / 3 }
		: { x: Math.max(0, size.width - panelWidth) / 2, y: size.height / 2 };
}
