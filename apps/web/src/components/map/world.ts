import type { CSSProperties } from "react";

import { tileSize, type LotFootprint } from "./lots";

// The world (#950; ADR-0010, "Map"): a field that runs past the screen. It is bounded, so the
// camera can be clamped to it, and it is wider than any lot by a grass margin, so the player never
// sees its edge. Pure functions over the lot table, so the bounds are tested without a layout.

/** A rectangle in the content's px. */
export interface Rect {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/** How many tiles of grass the world has around the lots, on every side (#950, decision 2). */
const worldMargin = 3;

/**
 * The world: the tiles the lots' footprints cover, widened by `margin` tiles on every side, as the
 * screen-aligned rectangle that contains that tile range. The ground fills all of it, the corners
 * outside the range's diamond included, so no edge shows anywhere inside it.
 */
export function findWorld(lots: readonly LotFootprint[], margin = worldMargin): Rect {
	const first = {
		col: Math.min(...lots.map((lot) => lot.col)) - margin,
		row: Math.min(...lots.map((lot) => lot.row)) - margin,
	};
	const last = {
		col: Math.max(...lots.map((lot) => lot.col + lot.footprint - 1)) + margin,
		row: Math.max(...lots.map((lot) => lot.row + lot.footprint - 1)) + margin,
	};
	const half = { x: tileSize.width / 2, y: tileSize.height / 2 };
	const x = (first.col - last.row) * half.x;
	const y = (first.col + first.row) * half.y;
	return {
		x,
		y,
		width: (last.col - first.row) * half.x + tileSize.width - x,
		height: (last.col + last.row) * half.y + tileSize.height - y,
	};
}

/**
 * The ground over `world`: the grass tile as a repeating background, in two layers of the same
 * image, the second offset by half a tile, so the diamonds of the two layers fill each other's
 * corners and every diamond sits on a grid cell (#950, decision 3). The first layer's cells start
 * at the content's origin, where tile (0, 0)'s box starts. No DOM node per tile. It reaches
 * `bleed` px past the world on every side, the part the HUD can show past the world's edge (#1038).
 */
export function findGroundStyle(world: Rect, grassUrl: string, bleed = 0): CSSProperties {
	const ground = widenRect(world, bleed);
	const image = `url("${grassUrl}")`;
	const size = `${String(tileSize.width)}px ${String(tileSize.height)}px`;
	const at = (dx: number, dy: number) => `${String(dx - ground.x)}px ${String(dy - ground.y)}px`;
	return {
		position: "absolute",
		left: ground.x,
		top: ground.y,
		width: ground.width,
		height: ground.height,
		backgroundImage: `${image}, ${image}`,
		backgroundSize: `${size}, ${size}`,
		backgroundPosition: `${at(0, 0)}, ${at(tileSize.width / 2, tileSize.height / 2)}`,
		backgroundRepeat: "repeat",
		pointerEvents: "none",
	};
}

function widenRect(rect: Rect, by: number): Rect {
	return {
		x: rect.x - by,
		y: rect.y - by,
		width: rect.width + 2 * by,
		height: rect.height + 2 * by,
	};
}
