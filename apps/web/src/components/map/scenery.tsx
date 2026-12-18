import { useState, type CSSProperties } from "react";

import { findArtUrl } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";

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
 * the props, drawn after them with each its depth as its z-index. Scenery only: no pointer events,
 * hidden from assistive technology. It reads only which owners are bought, so a clock tick redraws
 * none of it (ADR-0010, section 4, "The clock").
 */
export function Scenery({ layer }: SceneryProps) {
	const bought = useFarmShallow(selectOwnersBought);
	return listShownDecorations(layer, bought).map((each) => (
		<DecorationArt key={each.key} decoration={each} />
	));
}

interface DecorationArtProps {
	readonly decoration: Decoration;
}

/**
 * One decoration's real art, at its natural size × its scale, bottom centre where it stands; the
 * browser reads the size as the picture loads, so no size is typed. Unlike a lot's sprite, it has
 * no placeholder: with the art unset or failed it draws nothing, so the map looks as it did
 * without it (#1179). A failed URL is remembered, so it is never retried in a loop.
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
			onError={handleError}
			style={findDecorationStyle(decoration)}
		/>
	);
}

/**
 * How far a flat piece reaches past its tile on every edge, in px, square to the edge (#1244).
 * Each piece lands on fractional pixels, so the browser antialiases its diamond's edges, and two
 * half-covered edges side by side let the grass show through as a line. Drawn this much larger,
 * neighbours overlap by twice it (1.2 CSS px at the smallest zoom, 0.6), so no edge is half-covered.
 */
const roadOverlap = 1;

/**
 * What a flat piece's scale is multiplied by for `roadOverlap`: the art at `defaultArtScale` fills
 * its tile, and growing a diamond by `g` moves each edge out by `(g - 1) × ab / √(a² + b²)`, with
 * `a` and `b` its half width and half height.
 */
const roadGrowth = (() => {
	const [a, b] = [tileSize.width / 2, tileSize.height / 2];
	return 1 + (roadOverlap * Math.hypot(a, b)) / (a * b);
})();

/**
 * Scaled about its bottom centre, then moved up its own height and left half its width, so the
 * bottom centre lands on (`x`, `y`). A flat piece grows by `roadGrowth` about its tile's centre:
 * its bottom centre moves down half the growth, so its edges move out and its middle stays put
 * (#1244). `maxWidth` undoes the reset that would shrink it to its zero-width parent.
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
		...(depth === null ? {} : { zIndex: depth }),
	};
}
