import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";

import { findArtUrl } from "@/client/art";
import { defaultArtScale } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";
import { dropIn, spriteBreatheClass, spritePartClass } from "@/components/ui";

import { findDrawnPart } from "./art";
import {
	listGrownDecorations,
	listShownDecorations,
	selectOwnerSizes,
	selectWorkingPictures,
	type Decoration,
	type DecorationLayer,
	type OwnerSizes,
} from "./decorations";
import { isLit, unlit, type Light } from "./light";
import { tileSize } from "./lots";

export interface SceneryProps {
	readonly layer: DecorationLayer;
	/** Whose parts brighten with their lot's button (#1291). @default unlit */
	readonly light?: Light;
}

/**
 * The map's decorations (#1179): the roads, drawn before the lots, so they lie under every one, or
 * the props, drawn after them with each its depth as its z-index. Scenery only: no pointer events,
 * hidden from assistive technology. It reads only which owners are bought, their troughs' sizes and
 * which work, so a clock tick redraws none of it (ADR-0010, section 4, "The clock").
 */
export function Scenery({ layer, light = unlit }: SceneryProps) {
	const sizes = useFarmShallow(selectOwnerSizes);
	const working = useFarmShallow(selectWorkingPictures);
	useGrown(layer, sizes);
	return listShownDecorations(layer, sizes).map((each) => (
		<DecorationArt
			key={each.key}
			decoration={each}
			isLit={isLit(light, each)}
			isWorking={working.includes(each.key)}
		/>
	));
}

/**
 * Drops in what an owner's upgrade adds, a pen's sack, haystack or cart, as the map shows it
 * (#1527), and never as the farm loads. Pattern: `useBought`'s, a hook syncing the DOM with the
 * sizes in an effect.
 */
function useGrown(layer: DecorationLayer, sizes: OwnerSizes) {
	const before = useRef(sizes);
	useEffect(() => {
		const grown = listGrownDecorations(layer, before.current, sizes);
		before.current = sizes;
		for (const { key } of grown) {
			const drawn = findDrawnPart(key);
			if (drawn !== null) dropIn(drawn);
		}
	}, [layer, sizes]);
}

interface DecorationArtProps {
	readonly decoration: Decoration;
	/** Brightened with its lot's button, as a part of a hovered or focused lot (#1291). */
	readonly isLit: boolean;
	/** Breathing, as the picture of a working building (#1144, #1497). */
	readonly isWorking: boolean;
}

/** One decoration among the scenery, which lights up and breathes with its lot. */
function DecorationArt({ decoration, isLit, isWorking }: DecorationArtProps) {
	const partClass = isWorking ? `${spritePartClass} ${spriteBreatheClass}` : spritePartClass;
	return (
		<DecorationPicture
			decoration={decoration}
			data-decoration={decoration.key}
			// A part fades as its lot's button does (#1291); scenery never brightens.
			{...(decoration.isPart ? { className: partClass } : {})}
			{...(isLit ? { "data-lit": "" } : {})}
		/>
	);
}

export interface DecorationPictureProps extends Pick<ComponentProps<"img">, "className"> {
	readonly decoration: Decoration;
	readonly [data: `data-${string}`]: string;
}

/**
 * One decoration's real art, at its natural size × its scale, bottom centre where it stands; the
 * browser reads the size as the picture loads, so only a flat piece's least size is typed. Unlike a
 * lot's sprite, it has no placeholder: with the art unset or failed it draws nothing, so the map
 * looks as it did without it (#1179). A failed URL is remembered, so it is never retried in a loop.
 * It loads after the lots' pictures, lazily and at low priority, so the farm is playable before
 * its trees arrive (#1256, option 2), and with `crossOrigin`, as the hit board reads a lot part's
 * mask: one CORS mode is one cache entry, so a part's file is requested once, not twice (#1256).
 * A pen's ghost draws its parts through it too (`picture.tsx`), so they stand where they will.
 */
export function DecorationPicture({ decoration, ...props }: DecorationPictureProps) {
	const [failedUrl, setFailedUrl] = useState<string | null>(null);
	const url = findArtUrl(decoration.path);
	if (url === null || url === failedUrl) return null;

	const handleError = () => {
		setFailedUrl(url);
	};
	return (
		<img
			alt=""
			aria-hidden
			draggable={false}
			{...props}
			src={url}
			crossOrigin="anonymous"
			loading="lazy"
			fetchPriority="low"
			decoding="async"
			onError={handleError}
			style={findDecorationStyle(decoration)}
		/>
	);
}

/**
 * How many art px a flat piece's diamond is cropped by on every edge, square to the edge (#1244,
 * admin 18 Dec 2026, option B). The pack's single-tile road pieces aren't seamless: each diamond
 * has a faint edge (the tile's thickness or shadow), so side by side they draw a grid. Cropped on
 * every edge, not only the shared ones: a piece's outer margin is grass-coloured, so a road's
 * outline loses nothing visible. The admin tunes it on staging. 4/3 in the v3 export, a third of
 * the pack's size, so the crop stays 2/3 px on the map, as 4 pack px were (#1274).
 */
const roadCrop = 4 / 3;

/**
 * How far a flat piece's cropped diamond reaches past its tile on every edge, in map px, square to
 * the edge, so neighbours overlap and no edge is half-covered (#1244, #1246).
 */
const roadOverlap = 1;

/** A flat piece's tile in the art's own px: the art at `defaultArtScale` fills its tile. */
const artTile = {
	width: tileSize.width / defaultArtScale,
	height: tileSize.height / defaultArtScale,
};

/**
 * What a flat piece's scale is multiplied by, so its diamond, cropped by `roadCrop` art px, still
 * reaches `roadOverlap` px past its tile: at `g`, the drawn edge lies `g × (d - crop × artScale)`
 * from the centre, with `d` the tile's edge distance. One growth for both (#1244): #1246's overlap
 * is folded in, not stacked.
 */
const roadGrowth =
	(findEdgeDistance(tileSize) + roadOverlap) /
	(findEdgeDistance(tileSize) - roadCrop * defaultArtScale);

/**
 * A flat piece's `clip-path`: its diamond inset by `roadCrop` on every edge, in the picture's own
 * px from its bottom (where the diamond sits), so it scales with the picture (#1244).
 */
const roadClip = (() => {
	const [a, b] = [artTile.width / 2, artTile.height / 2];
	const inset = 1 - roadCrop / findEdgeDistance(artTile);
	const point = (x: number, y: number) =>
		`${String(roundPx(x))}px calc(100% - ${String(roundPx(y))}px)`;
	const corners = [
		point(a, b + b * inset),
		point(a + a * inset, b),
		point(a, b - b * inset),
		point(a - a * inset, b),
	];
	return `polygon(${corners.join(", ")})`;
})();

/**
 * Moved up its own height and left half its width, so its bottom centre lands on (`x`, `y`), then
 * scaled about that point, which is its transform origin too, so a part that breathes or pops in
 * (#1497) grows from where it stands. A flat piece is clipped by `roadClip` and grows by
 * `roadGrowth` about its tile's centre: its bottom centre moves down half the growth, so its edges
 * move out and its middle stays put (#1244). Its least size is its tile's in art px, which its art
 * fills: without it the box is 0×0 until the art loads, the clip lies off it, and Chromium's lazy
 * loader never sees the piece in view, so never requests it (#1336). `maxWidth`
 * undoes the reset that would shrink it to its zero-width parent.
 */
function findDecorationStyle({ x, y, scale, depth, isFlat, isFlipped }: Decoration): CSSProperties {
	const growth = isFlat ? roadGrowth : 1;
	const drawnScale = scale * growth;
	return {
		position: "absolute",
		left: x,
		top: y + ((growth - 1) * tileSize.height) / 2,
		maxWidth: "none",
		// A flipped prop mirrors about its bottom centre, so it keeps its place (#952).
		transform: `scale(${isFlipped ? `${String(-drawnScale)}, ${String(drawnScale)}` : String(drawnScale)}) translate(-50%, -100%)`,
		transformOrigin: "0 0",
		pointerEvents: "none",
		...(isFlat ? { clipPath: roadClip, minWidth: artTile.width, minHeight: artTile.height } : {}),
		...(depth === null ? {} : { zIndex: depth }),
	};
}

/** How far a diamond's edges lie from its centre, square to the edge. */
function findEdgeDistance({ width, height }: { readonly width: number; readonly height: number }) {
	const [a, b] = [width / 2, height / 2];
	return (a * b) / Math.hypot(a, b);
}

/** A px value to 3 decimals, so the clip reads plainly in the DOM. */
function roundPx(value: number): number {
	return Math.round(value * 1000) / 1000;
}
