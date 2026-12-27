import { useLayoutEffect, useState, type CSSProperties } from "react";

import {
	firstMill,
	firstPen,
	selectHintStep,
	selectMillTimeLeft,
	selectPlot,
	type HintStep,
} from "@/client/store";
import { useFarm } from "@/client/store/context";
import { HintTag } from "@/components/ui";
import { hintWaitNote, phraseHint } from "@/components/words";

import { followArt } from "./art";
import { findPenStage } from "./decorations";
import { findFootprintBox, findStartingFrame, lots, tileSize, type Lot } from "./lots";
import { findArtTop, placeAt, type View, type Visible } from "./view";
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
			{hint.openPlot === null && <BuildingHint view={view} />}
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

/**
 * The onboarding tag at the feed mill, the chicken pen or the order stall (#1439). One to buy has it
 * over its ghost, 6 map px clear of the picture, whether or not the farm has the coins, since its Buy
 * tag hangs under the lot. The bought mill has it under the lot, as a plot does, clear of the goods
 * over its art. The bought pen has it over its feed bubble, since a phone's HUD would cover it under
 * the lot. The stall has it under the lot too, beside the one at the Orders tile (admin, 26 Dec
 * 2026), but only while the stall is on screen: the tile's tag says it to a player who can't see it.
 */
function BuildingHint({ view }: { readonly view: View }) {
	const step = useFarm(selectHintStep);
	const lot = step === null ? null : hintLots[step];
	if (step === null || lot === null) return null;

	if (step === "buy" || step === "buyPen") return <BuyHint key={step} {...{ view, lot, step }} />;

	if (step === "feed") return <FeedHint view={view} />;

	const point = findHintPoint(lot);
	if (step === "deliver" && !isOnScreen(view, point.x)) return null;

	return (
		<span key={step} style={findHintStyle(point)}>
			<HintTag edges={findEdges(view, point.x)}>
				{step === "cook" ? <CookLeft /> : phraseHint(step)}
			</HintTag>
		</span>
	);
}

/** Over the middle of the pen, clear of the bubble, whose size is its own at every zoom. */
function FeedHint({ view }: { readonly view: View }) {
	const { x, y, width } = findFootprintBox(pen);
	const middle = x + width / 2;
	return (
		<span style={findHintStyle({ x: middle, y: y + (findPenStage(pen)?.trough.y ?? 0) })}>
			<span className="relative -top-14 block">
				<HintTag side="over" edges={findEdges(view, middle)}>
					{phraseHint("feed")}
				</HintTag>
			</span>
		</span>
	);
}

/** "Feed ready in 45 s". A clock leaf, as `TimeLeft` is. */
function CookLeft() {
	return phraseHint("cook", useFarm(selectMillTimeLeft));
}

interface BuyHintProps {
	readonly view: View;
	readonly lot: Lot;
	readonly step: "buy" | "buyPen";
}

function BuyHint({ view, lot, step }: BuyHintProps) {
	const artTop = useGhostTop(lot);
	if (artTop === null) return null;

	const { x, y, width } = findFootprintBox(lot);
	const middle = x + width / 2;
	return (
		<span style={findHintStyle({ x: middle, y: y + artTop - tileSize.height * overCorner })}>
			<HintTag side="over" edges={findEdges(view, middle)}>
				{phraseHint(step)}
			</HintTag>
		</span>
	);
}

/**
 * The top of `lot`'s ghost, in the lot's px: of its highest picture, since a pen's ghost is its
 * parts. Null until one is drawn.
 */
function useGhostTop({ kind, index }: Lot): number | null {
	const [top, setTop] = useState<number | null>(null);
	// Read from the page, as the field finds its plots: the ghost is the lot's, in its own button.
	useLayoutEffect(() => {
		const tile = document.querySelector(
			`[data-lot-tile="${kind}"][data-lot-index="${String(index)}"]`,
		);
		const box = tile?.parentElement ?? null;
		if (box === null) return;

		const tops = new Map<HTMLElement, number>();
		const stops = [...box.querySelectorAll<HTMLElement>("[data-lot-ghost]")].map((ghost) =>
			followArt(box, ghost, findArtTop, (found) => {
				if (found === null) tops.delete(ghost);
				else tops.set(ghost, found);
				setTop(tops.size === 0 ? null : Math.min(...tops.values()));
			}),
		);
		return () => {
			for (const stop of stops) stop();
		};
	}, [kind, index]);
	return top;
}

const mill = findLot("facility", firstMill);
const pen = findLot("pen", firstPen);
const stall = findLot("orderStall", 0);

/** The building each step points at; null for a step on the field. */
export const hintLots = {
	plant: null,
	more: null,
	wait: null,
	harvest: null,
	deliver: stall,
	buy: mill,
	make: mill,
	buyPen: pen,
	cook: mill,
	collect: mill,
	feed: pen,
} as const satisfies Record<HintStep, Lot | null>;

/** Whether `step` points at the feed mill, the first building the hints lead to. */
export function isAtMill(step: HintStep | null): boolean {
	return step !== null && hintLots[step] === mill;
}

function findLot(kind: Lot["kind"], index: number): Lot {
	const found = lots.find((lot) => lot.kind === kind && lot.index === index);
	if (found === undefined) throw new Error(`The map has no ${kind} ${String(index)} to hint at.`);

	return found;
}

/** How far down the visible map the glide puts the first building's lot (#1294's Resolution). */
const buildingDown = 0.4;
/** What the tags at the lot take of the screen in their own px, which never shrink with the map. */
const tagRoom = { side: 113, above: 45, below: 48 } as const;

/**
 * The view that brings the first building to its place, or null while it already stands comfortably
 * in view: its middle far enough inside `visible` for the tag's whole width beside it, its art and
 * the tag above it, and its Buy tag below (#1294's motion sheet, "to-first-building").
 */
export function findBuildingView(view: View, visible: Visible): View | null {
	const { x, y, width, height } = findFootprintBox(mill);
	const middle = { x: x + width / 2, y: y + height / 2 };
	const at = { x: view.x + middle.x * view.scale, y: view.y + middle.y * view.scale };
	// The mill's art stands about as tall over its lot's middle as the lot is wide.
	const isInView =
		at.x >= visible.left + tagRoom.side &&
		at.x <= visible.right - tagRoom.side &&
		at.y >= visible.top + width * view.scale + tagRoom.above &&
		at.y <= visible.bottom - (height / 2) * view.scale - tagRoom.below;
	return isInView ? null : placeAt(view, middle, visible, buildingDown);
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
	make: null,
	buyPen: null,
	cook: null,
	collect: null,
	feed: null,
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

/** Whether content point `x` is between the screen's side edges, which the map fills, at `view`. */
function isOnScreen(view: View, x: number): boolean {
	const left = view.x + x * view.scale;
	return left >= 0 && left <= window.innerWidth;
}
