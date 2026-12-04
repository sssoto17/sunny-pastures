import type { CSSProperties } from "react";

import { lots, tileSize } from "./lots";

/**
 * The farm board (#612; ADR-0010, "a board game on a kitchen table"): a thick isometric slab of
 * grass under the lots, one tile wider than they reach on every side, with faint tile lines like a
 * board game's squares, and a few tufts of grass in its margin that bob gently. The tufts use
 * `animate-ambient`, which runs only under `prefers-reduced-motion: no-preference` (ADR-0010,
 * "Accessibility bar"). The board is drawn, not a sprite, so it takes the scene tokens as they are.
 * It takes no pointer events, so a press reaches the lot tiles above it (#699).
 */
export function FarmBoard() {
	return (
		<svg
			aria-hidden="true"
			width={box.width}
			height={box.height}
			viewBox={`0 0 ${String(box.width)} ${String(box.height)}`}
			style={boardStyle}
		>
			{/* The float shadow is on the still slab only, so the moving tufts never make the
			    browser recompute a blurred filter each frame (#612 audit). */}
			<g className="drop-shadow-[0_10px_24px_rgb(60_40_20/0.18)]">
				<polygon
					points={toPoints([left, bottom, below(bottom), below(left)])}
					className="fill-scene-soil"
				/>
				<polygon
					points={toPoints([bottom, right, below(right), below(bottom)])}
					className="fill-scene-soil-2"
				/>
				<polygon
					points={toPoints([top, right, bottom, left])}
					className="fill-scene-grass stroke-scene-grass-2"
					strokeWidth={2}
				/>
			</g>
			<g className="stroke-scene-grass-2" strokeWidth={1.5} opacity={0.6}>
				{gridLines.map(([from, to]) => (
					<line key={toPoints([from])} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
				))}
			</g>
			{tufts.map((tuft, i) => (
				<g
					key={`${String(tuft.col)},${String(tuft.row)}`}
					className="animate-ambient"
					// Out of step, so the tufts sway like grass in a breeze rather than marching.
					style={{ animationDelay: `${String(-i * 400)}ms` }}
				>
					<path
						d={tuftPath(placeOf(tuft))}
						className="fill-none stroke-scene-grass-3"
						strokeWidth={2.5}
						strokeLinecap="round"
					/>
				</g>
			))}
		</svg>
	);
}

interface Point {
	readonly x: number;
	readonly y: number;
}

/** How many tiles of margin the board has around the lots. */
const margin = 1;
/** How thick the board is drawn, in px. */
const thickness = 14;

const cols = lots.map((lot) => lot.col);
const rows = lots.map((lot) => lot.row);
const first = { col: Math.min(...cols) - margin, row: Math.min(...rows) - margin };
const last = { col: Math.max(...cols) + 1 + margin, row: Math.max(...rows) + 1 + margin };

/**
 * A grid corner in the content's px: the top point of tile (col, row), which `lotPosition` puts
 * half a tile in from the left of its sprite and `(width - height) / 2` down (#699).
 */
function cornerAt(col: number, row: number): Point {
	return {
		x: ((col - row) * tileSize.width) / 2 + tileSize.width / 2,
		y: ((col + row) * tileSize.height) / 2 + (tileSize.width - tileSize.height) / 2,
	};
}

const origin = {
	x: cornerAt(first.col, last.row).x,
	y: cornerAt(first.col, first.row).y,
};
const box = {
	width: cornerAt(last.col, first.row).x - origin.x,
	height: cornerAt(last.col, last.row).y + thickness - origin.y,
};

/** A corner in the board's own px, from the top left of its box. */
function placeAt(col: number, row: number): Point {
	const corner = cornerAt(col, row);
	return { x: corner.x - origin.x, y: corner.y - origin.y };
}

const top = placeAt(first.col, first.row);
const right = placeAt(last.col, first.row);
const bottom = placeAt(last.col, last.row);
const left = placeAt(first.col, last.row);

function below(point: Point): Point {
	return { x: point.x, y: point.y + thickness };
}

function toPoints(points: readonly Point[]): string {
	return points.map((p) => `${String(p.x)},${String(p.y)}`).join(" ");
}

const gridLines: readonly (readonly [Point, Point])[] = [
	...rangeOf(first.col + 1, last.col).map(
		(col) => [placeAt(col, first.row), placeAt(col, last.row)] as const,
	),
	...rangeOf(first.row + 1, last.row).map(
		(row) => [placeAt(first.col, row), placeAt(last.col, row)] as const,
	),
];

function rangeOf(from: number, to: number): number[] {
	return Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
}

/** The board's own px, absolute in the map's content, under every lot. */
const boardStyle: CSSProperties = {
	position: "absolute",
	left: origin.x,
	top: origin.y,
	overflow: "visible",
	pointerEvents: "none",
};

/** Tiles no lot stands on: the margin, and the lane between the plots and the buildings. */
const tufts = [
	{ col: first.col, row: 0 },
	{ col: 1, row: first.row },
	{ col: last.col - 1, row: 1 },
	{ col: 3, row: 2 },
	{ col: 0, row: last.row - 1 },
	{ col: last.col - 1, row: last.row - 1 },
] as const satisfies readonly { readonly col: number; readonly row: number }[];

/** The middle of a tile, in the board's px. */
function placeOf(tile: { readonly col: number; readonly row: number }): Point {
	return placeAt(tile.col + 0.5, tile.row + 0.5);
}

/** Three blades of grass rising from `at`. */
function tuftPath(at: Point): string {
	const { x, y } = at;
	return [
		`M${String(x - 6)},${String(y)} q-1,-7 -5,-11`,
		`M${String(x)},${String(y)} q0,-9 1,-14`,
		`M${String(x + 6)},${String(y)} q1,-7 5,-10`,
	].join(" ");
}
