import type { CSSProperties } from "react";

import { findBounds, findFootprintBox, tileSize, type LotFootprint } from "./lots";

// The world (#950; ADR-0010, "Map"): the part of the field the camera keeps to, the lots and a grass
// margin around them (#1040). The ground is drawn past it wherever the screen shows more, so the
// player never sees the field's edge. Pure functions over the lot table, so the bounds are tested
// without a layout.

/** A rectangle in the content's px. */
export interface Rect {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/**
 * How much grass the world has past the lots' footprints, on every side, in px: a tile and a half,
 * so a building's art at the edge has room above it and little empty field is left (#1040).
 */
const worldMargin = 1.5 * tileSize.width;

/**
 * The world: the box around the lots' footprints as they are drawn, widened by `margin` px on every
 * side, and widened again to hold every box in `reaches`, the map's decorations (#1179), so the
 * edge never cuts the outermost one off. Rejected (#1040): the rectangle around the lots' tile
 * range (#950), whose diamond leaves its four corners empty, so the player could pan far from every
 * lot.
 */
export function findWorld(
	lots: readonly LotFootprint[],
	reaches: readonly Rect[] = [],
	margin = worldMargin,
): Rect {
	return findBounds([widenRect(findBounds(lots.map(findFootprintBox)), margin), ...reaches]);
}

/** Over every lot's and prop's depth, `col + row` of a tile on the map. */
const overLots = 1000;

/** A layer over every lot, from the content's origin, that lets presses through. */
export const overLotsStyle: CSSProperties = {
	position: "absolute",
	left: 0,
	top: 0,
	zIndex: overLots,
	pointerEvents: "none",
};

/**
 * The ground over `world`: the grass tile as a repeating background, in two layers of the same
 * image, the second offset by half a tile, so the diamonds of the two layers fill each other's
 * corners and every diamond sits on a grid cell (#950, decision 3). The first layer's cells start
 * at the content's origin, where tile (0, 0)'s box starts. No DOM node per tile. It reaches
 * `bleed` px past the world on every side: what shows past its edge behind the HUD (#1038) or beside a
 * world smaller than the screen (#1040).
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
