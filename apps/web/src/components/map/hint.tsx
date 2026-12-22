import type { CSSProperties } from "react";

import { selectHintStep, selectPlot, type HintStep } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { HintTag } from "@/components/ui";
import { hintWaitNote, phraseHint } from "@/components/words";

import { findFootprintBox, findStartingFrame, lots, tileSize, type Lot } from "./lots";
import type { View } from "./view";
import { overLotsStyle } from "./world";

/** What the onboarding tag needs from the screen: the plot whose crop bubbles are open, or null. */
export interface MapHint {
	readonly openPlot: number | null;
}

export interface MapHintsProps {
	readonly view: View;
	/** Without one the tag is hidden. */
	readonly hint: MapHint | null | undefined;
}

/** The onboarding tags' layer on the map (#1439), over every lot, which lets presses through. */
export function MapHints({ view, hint }: MapHintsProps) {
	if (hint === null || hint === undefined) return null;

	return (
		<div style={overLotsStyle}>
			<FieldHint view={view} openPlot={hint.openPlot} />
		</div>
	);
}

interface FieldHintProps {
	readonly view: View;
	/** The plot whose crop bubbles are open, which the tag moves to; null while none is. */
	readonly openPlot: number | null;
}

/**
 * The onboarding tag on the field (#1439, decided in #1294): under the plot to press next, or under
 * the plot whose crop bubbles are open. It lies in the map's content, so it moves with its plot, and
 * is never drawn smaller than its real size. It goes at once and comes back at the next piece.
 * Pattern: a container over the store's step, the look in the `HintTag` atom, as `StallBell` is over
 * `BellToken`. Rejected: a feature of its own, which would need the map's lots and camera.
 */
function FieldHint({ view, openPlot }: FieldHintProps) {
	const step = useFarm(selectHintStep);
	const waiting = useFarm((store) => {
		const status = step === null ? null : plotStatuses[step];
		const isWaiting = (lot: Lot) => selectPlot(lot.index)(store)?.status === status;
		return plotsFromMiddle.find(isWaiting)?.index ?? null;
	});
	const index = openPlot ?? waiting;
	const lot = plotsFromMiddle.find((each) => each.index === index);
	if (step === null || lot === undefined) return null;

	const place = openPlot === null ? step : "bubbles";
	const point = findHintPoint(lot);
	return (
		// A new key at each step and plot, so the tag comes in anew and never travels (#1294).
		<span key={`${place}-${String(lot.index)}`} style={findHintStyle(point)}>
			<HintTag edges={findEdges(view, point.x)} note={place === "wait" ? hintWaitNote : undefined}>
				{place === "wait" ? <TimeLeft index={lot.index} /> : phraseHint(place)}
			</HintTag>
		</span>
	);
}

/** "Ready in 1 min 53 s", for the plot the tag hangs under. A clock leaf: only it reads `now`. */
function TimeLeft({ index }: { readonly index: number }) {
	const left = useFarm((store) => {
		const plot = selectPlot(index)(store);
		return plot?.status === "growing" ? plot.readyAt - store.now : 0;
	});
	return phraseHint("wait", left);
}

/** What the plot a step points at holds; null for a step that isn't on the field. */
const plotStatuses = {
	plant: "empty",
	more: "empty",
	harvest: "ready",
	wait: "growing",
	deliver: null,
	buy: null,
} as const satisfies Record<HintStep, "empty" | "ready" | "growing" | null>;

/** The plots, those nearest the middle of the first view first (#1294's Resolution). */
export const plotsFromMiddle: readonly Lot[] = sortFromMiddle(
	lots.filter((lot) => lot.kind === "plot"),
);

function sortFromMiddle(plots: readonly Lot[]): readonly Lot[] {
	const frame = findStartingFrame();
	const findDistance = (lot: Lot) => {
		const box = findFootprintBox(lot);
		return Math.hypot(
			box.x + box.width / 2 - (frame.x + frame.width / 2),
			box.y + box.height / 2 - (frame.y + frame.height / 2),
		);
	};
	return plots.toSorted((a, b) => findDistance(a) - findDistance(b));
}

/**
 * How far above the plot's front corner the card's top stands, as a share of a tile's height, so its
 * arrow lies on the corner: the prototype's 6 px of 74.
 */
const overCorner = 6 / 74;

/** The point the tag hangs from, in the map's content px. */
function findHintPoint(lot: Lot): { readonly x: number; readonly y: number } {
	const { x, y, width, height } = findFootprintBox(lot);
	return { x: x + width / 2, y: y + height - tileSize.height * overCorner };
}

function findHintStyle({ x, y }: { readonly x: number; readonly y: number }): CSSProperties {
	return {
		position: "absolute",
		left: x,
		top: y,
		transformOrigin: "0 0",
		scale: "max(1, calc(1 / var(--map-zoom, 1)))",
	};
}

/**
 * How far content point `x` is from the screen's edges at `view`, in the tag's own px: the map fills
 * the screen, and the tag is drawn at the map's zoom but never under its real size.
 */
export function findEdges(view: View, x: number): { left: string; right: string } {
	const drawn = Math.max(1, view.scale);
	const left = (view.x + x * view.scale) / drawn;
	return { left: `${String(left)}px`, right: `calc(100vw / ${String(drawn)} - ${String(left)}px)` };
}
