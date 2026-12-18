import { useState, type CSSProperties } from "react";

import { findArtUrl } from "@/client/sprites";
import { useFarmShallow } from "@/client/store/context";

import {
	listShownDecorations,
	selectOwnersBought,
	type Decoration,
	type DecorationLayer,
} from "./decorations";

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
 * Scaled about its bottom centre, then moved up its own height and left half its width, so the
 * bottom centre lands on (`x`, `y`). `maxWidth` undoes the reset that would shrink it to its
 * zero-width parent.
 */
function findDecorationStyle({ x, y, scale, depth, isFlipped }: Decoration): CSSProperties {
	return {
		position: "absolute",
		left: x,
		top: y,
		maxWidth: "none",
		// A flipped prop mirrors about its bottom centre, so it keeps its place (#952).
		transform: `translate(-50%, -100%) scale(${isFlipped ? `${String(-scale)}, ${String(scale)}` : String(scale)})`,
		transformOrigin: "bottom center",
		pointerEvents: "none",
		...(depth === null ? {} : { zIndex: depth }),
	};
}
