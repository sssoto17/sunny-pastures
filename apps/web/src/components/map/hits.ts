import { findFootprintBox, lotDepth, type Lot, type LotFootprint } from "./lots";
import type { Rect } from "./world";

// A piece's hit area (#1207; ADR-0010, "Hit areas"): what you see is what you hit. A picture's
// visible pixels, read once into a mask of `hitCell` squares, become a `clip-path` on a box in the
// piece's button, so the browser itself hit-tests them, back to front, for hover, presses and the
// swipe's `elementFromPoint`. Pure functions over masks and the lot table, so the rule is tested
// without a layout.

/** A hit shape's square, in content px: a roof's edge is within 4 px of its pixels at zoom 1. */
export const hitCell = 4;

/** A read picture's pixels, RGBA bytes row by row: the shape of a canvas's `ImageData`. */
export interface Pixels {
	readonly width: number;
	readonly height: number;
	readonly data: ArrayLike<number>;
}

/** Where a picture shows, in squares from its top left: `cells[row * cols + col]`. */
export interface AlphaMask {
	readonly cols: number;
	readonly rows: number;
	readonly cells: readonly boolean[];
}

/** A mask of `hitCell` squares placed at (`x`, `y`) in the content's px. */
export interface HitShape {
	readonly x: number;
	readonly y: number;
	readonly mask: AlphaMask;
}

/** A piece's picture shape, with the lot's place in the stack: its index in `lots`. */
export interface PlacedShape {
	readonly lot: Lot;
	readonly order: number;
	readonly shape: HitShape;
}

/** The alpha from which a pixel counts as visible: soft shadows and halos stay see-through. */
const visibleAlpha = 128;

/**
 * The squares of `cell` × `cell` pixels in which any pixel is visible. The last row and column may
 * be partial.
 */
export function buildAlphaMask(pixels: Pixels, cell: number): AlphaMask {
	const cols = Math.ceil(pixels.width / cell);
	const rows = Math.ceil(pixels.height / cell);
	const cells = Array.from({ length: cols * rows }, () => false);
	for (let y = 0; y < pixels.height; y++) {
		for (let x = 0; x < pixels.width; x++) {
			const alpha = pixels.data[(y * pixels.width + x) * 4 + 3] ?? 0;
			if (alpha >= visibleAlpha) cells[Math.floor(y / cell) * cols + Math.floor(x / cell)] = true;
		}
	}
	return { cols, rows, cells };
}

/**
 * `mask` mirrored left to right, for a picture drawn flipped (#952). A partial last column becomes
 * the first, so the shape may sit up to a square off the picture's edge.
 */
export function mirrorMask(mask: AlphaMask): AlphaMask {
	const cells = Array.from({ length: mask.cells.length }, (_unused, i) => {
		const row = Math.floor(i / mask.cols);
		return mask.cells[row * mask.cols + mask.cols - 1 - (i % mask.cols)] === true;
	});
	return { ...mask, cells };
}

/**
 * A picture's shape on the map. A plot's crop counts only off every other plot's tile, so a tall
 * crop never takes the press, or the swipe, meant for the plot behind it (#1207, rule 3; #699).
 */
export function placePicture(lot: Lot, shape: HitShape, plots: readonly LotFootprint[]): HitShape {
	if (lot.kind !== "plot") return shape;

	const others = plots.filter((plot) => plot !== lot).map(findFootprintBox);
	const cells = shape.mask.cells.map((isVisible, i) => {
		const square = findSquare(shape, i);
		return isVisible && !others.some((box) => touchesDiamond(box, square));
	});
	return { ...shape, mask: { ...shape.mask, cells } };
}

/**
 * A tile's shape where a piece drawn behind it shows over it: its diamond, less every square where
 * that piece is visible, since a bare tile never takes a press from a piece seen there (#1207,
 * rule 2). Null where nothing behind shows over it, so it keeps its exact diamond; a plot's tile
 * is always its own (rule 3), so a plot gets null too.
 */
export function findTileMask(
	lot: Lot,
	order: number,
	shapes: readonly PlacedShape[],
): AlphaMask | null {
	if (lot.kind === "plot") return null;

	const box = findFootprintBox(lot);
	const behind = shapes.filter((placed) => isBehind(placed, { lot, order }));
	const cols = Math.ceil(box.width / hitCell);
	const rows = Math.ceil(box.height / hitCell);
	const squares = Array.from({ length: cols * rows }, (_, i) => {
		const middle = {
			x: box.x + ((i % cols) + 0.5) * hitCell,
			y: box.y + (Math.floor(i / cols) + 0.5) * hitCell,
		};
		if (!isInDiamond(box, middle)) return "off";

		return behind.some((placed) => isShapeAt(placed.shape, middle)) ? "hole" : "tile";
	});
	if (!squares.includes("hole")) return null;

	return { cols, rows, cells: squares.map((square) => square === "tile") };
}

/**
 * A mask as an SVG path in the px of a box at its top left: one rectangle per run of visible
 * squares in a row, so the runs never overlap. Empty when nothing shows.
 */
export function traceMask(mask: AlphaMask): string {
	const runs: string[] = [];
	for (let row = 0; row < mask.rows; row++) {
		let start = -1;
		for (let col = 0; col <= mask.cols; col++) {
			const isVisible = col < mask.cols && mask.cells[row * mask.cols + col] === true;
			if (isVisible && start < 0) start = col;
			if (!isVisible && start >= 0) {
				runs.push(
					`M${String(start * hitCell)} ${String(row * hitCell)}h${String((col - start) * hitCell)}v${String(hitCell)}h${String((start - col) * hitCell)}z`,
				);
				start = -1;
			}
		}
	}
	return runs.join("");
}

/** Whether a visible square of `shape` holds `point`, in the content's px. */
export function isShapeAt(shape: HitShape, point: { x: number; y: number }): boolean {
	const col = Math.floor((point.x - shape.x) / hitCell);
	const row = Math.floor((point.y - shape.y) / hitCell);
	if (col < 0 || row < 0 || col >= shape.mask.cols || row >= shape.mask.rows) return false;

	return shape.mask.cells[row * shape.mask.cols + col] === true;
}

/** Whether `point` falls inside the diamond inscribed in `box`, its edge included. */
export function isInDiamond(box: Rect, point: { x: number; y: number }): boolean {
	return diamondDistance(box, point) <= 1;
}

/** Whether `a` is drawn behind `b`: a smaller depth, or the same depth and earlier in `lots`. */
function isBehind(
	a: { lot: LotFootprint; order: number },
	b: { lot: LotFootprint; order: number },
): boolean {
	const [depthA, depthB] = [lotDepth(a.lot), lotDepth(b.lot)];
	return depthA < depthB || (depthA === depthB && a.order < b.order);
}

/** Square `i` of `shape`, in the content's px. */
function findSquare(shape: HitShape, i: number): Rect {
	const { cols } = shape.mask;
	return {
		x: shape.x + (i % cols) * hitCell,
		y: shape.y + Math.floor(i / cols) * hitCell,
		width: hitCell,
		height: hitCell,
	};
}

/**
 * Whether `square` overlaps the diamond in `box` by more than an edge: the diamond's scaled
 * distance is separable in x and y, so its least value over the square is at the square's point
 * nearest the diamond's middle.
 */
function touchesDiamond(box: Rect, square: Rect): boolean {
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const nearest = {
		x: Math.min(Math.max(middle.x, square.x), square.x + square.width),
		y: Math.min(Math.max(middle.y, square.y), square.y + square.height),
	};
	return diamondDistance(box, nearest) < 1;
}

/** How far `point` is from the middle of `box`'s diamond, where 1 is its edge. */
function diamondDistance(box: Rect, point: { x: number; y: number }): number {
	const dx = Math.abs(point.x - (box.x + box.width / 2)) / (box.width / 2);
	const dy = Math.abs(point.y - (box.y + box.height / 2)) / (box.height / 2);
	return dx + dy;
}
