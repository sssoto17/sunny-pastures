import { useState, type CSSProperties } from "react";

import { defaultArtScale, findArtUrl, isArtSet } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";
import { SheetSprite } from "@/components/ui";

import { listPenAnimals, selectHerdSizes, stackByFeet, type PenAnimal } from "./animals";
import {
	listShownDecorations,
	selectOwnersBought,
	type Decoration,
	type DecorationLayer,
} from "./decorations";
import { tileSize } from "./lots";

export interface SceneryProps {
	readonly layer: DecorationLayer;
}

/**
 * The map's decorations (#1179): the roads, drawn before the lots, so they lie under every one, or
 * the props, drawn after them with each its depth as its z-index, and the pens' animals among them,
 * merged by their feet (#1320). Scenery only: no pointer events, so a press on an animal falls to
 * its pen's tile, and hidden from assistive technology. It reads only which owners are bought and
 * how many animals each pen holds, so a clock tick redraws none of it (ADR-0010, section 4).
 */
export function Scenery({ layer }: SceneryProps) {
	const bought = useFarmShallow(selectOwnersBought);
	const herds = useFarmShallow(selectHerdSizes);
	const shown = listShownDecorations(layer, bought);
	const drawn = layer === "props" && isArtSet() ? stackByFeet(shown, listAnimals(herds)) : shown;
	return drawn.map((each) =>
		"idle" in each ? (
			<AnimalArt key={each.key} animal={each} />
		) : (
			<DecorationArt key={each.key} decoration={each} />
		),
	);
}

function listAnimals(herds: ReturnType<typeof selectHerdSizes>): readonly PenAnimal[] {
	return [
		...listPenAnimals("chickenPen", herds.chickenPen),
		...listPenAnimals("cowPen", herds.cowPen),
	];
}

interface AnimalArtProps {
	readonly animal: PenAnimal;
}

/** One animal, its feet where it stands: the art only, so with the art unset none is drawn. */
function AnimalArt({ animal }: AnimalArtProps) {
	const { x, y, depth, side, idle, eat, isFlipped, offset } = animal;
	return (
		<span
			data-animal={animal.key}
			style={{
				position: "absolute",
				left: x,
				top: y,
				transform: "translate(-50%, -100%)",
				pointerEvents: "none",
				zIndex: depth,
			}}
		>
			<SheetSprite
				src={findArtUrl(idle) ?? ""}
				altSrc={findArtUrl(eat) ?? ""}
				size={side}
				offset={offset}
				isFlipped={isFlipped}
			/>
		</span>
	);
}

interface DecorationArtProps {
	readonly decoration: Decoration;
}

/**
 * One decoration's real art, at its natural size × its scale, bottom centre where it stands; the
 * browser reads the size as the picture loads, so no size is typed. Unlike a lot's sprite, it has
 * no placeholder: with the art unset or failed it draws nothing, so the map looks as it did
 * without it (#1179). A failed URL is remembered, so it is never retried in a loop.
 * It loads after the lots' pictures, lazily and at low priority, so the farm is playable before
 * its trees arrive (#1256, option 2), and with `crossOrigin`, as the hit board reads a lot part's
 * mask: one CORS mode is one cache entry, so a part's file is requested once, not twice (#1256).
 */
function DecorationArt({ decoration }: DecorationArtProps) {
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
			data-decoration={decoration.key}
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
 * outline loses nothing visible. The admin tunes it on staging.
 */
const roadCrop = 4;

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
 * Scaled about its bottom centre, then moved up its own height and left half its width, so the
 * bottom centre lands on (`x`, `y`). A flat piece is clipped by `roadClip` and grows by
 * `roadGrowth` about its tile's centre: its bottom centre moves down half the growth, so its edges
 * move out and its middle stays put (#1244). `maxWidth` undoes the reset that would shrink it to
 * its zero-width parent.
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
		transform: `translate(-50%, -100%) scale(${isFlipped ? `${String(-drawnScale)}, ${String(drawnScale)}` : String(drawnScale)})`,
		transformOrigin: "bottom center",
		pointerEvents: "none",
		...(isFlat ? { clipPath: roadClip } : {}),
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
