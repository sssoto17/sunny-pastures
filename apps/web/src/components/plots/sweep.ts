import type { PointerEvent } from "react";

import type { FarmState } from "@sunny-pastures/sim";

import { readPlotIndex } from "./view";

// The field's gestures (#1091, admin 14 Dec 2026): a swipe from a ripe plot harvests every ripe plot
// it passes, and a drag from a crop bubble plants every empty plot it passes. Each plot it enters
// is one step, one action, checked on the farm the step before left; the first refusal ends it, so
// it says so once. A tap does the same for one plot, so no plot needs the gesture (WCAG 2.5.7).

/** How far a pointer travels before a press becomes a sweep, in px: the map's drag threshold. */
const sweepThreshold = 4;

export interface Sweep {
	/** The farm at the press, from which the first step is checked. */
	readonly farm: FarmState;
	/** Whether a plot is one this sweep acts on: ripe for a swipe, empty for a drag. */
	readonly isTarget: (farm: FarmState, index: number) => boolean;
	/** One plot's step: the farm it leaves, or null once the sim refuses. */
	readonly step: (farm: FarmState, index: number) => FarmState | null;
	/** The plot the press began on or for, acted on first once the press becomes a sweep. */
	readonly first: number;
	/** Called once, as the press becomes a sweep: a bubble's strip gets out of the way. */
	readonly onStart?: () => void;
}

/**
 * Starts following a press as a possible sweep, from the capture phase, since the React Aria button
 * under it keeps its press to itself: until it moves past the threshold it is a tap, which that
 * button handles.
 */
export function startSweep(event: PointerEvent<HTMLElement>, sweep: Sweep): void {
	// Only the primary button sweeps: a right-click's menu takes its pointerup, which would leave
	// the sweep running under a hovering mouse.
	if (event.button !== 0) return;

	const { pointerId } = event;
	const origin = { x: event.clientX, y: event.clientY };
	const visited = new Set<number>();
	let { farm }: { farm: FarmState | null } = sweep;
	let isSweeping = false;

	const visit = (index: number) => {
		if (farm === null || visited.has(index)) return;

		visited.add(index);
		if (sweep.isTarget(farm, index)) farm = sweep.step(farm, index);
	};
	const handleMove = (move: globalThis.PointerEvent) => {
		if (move.pointerId !== pointerId) return;

		// A lost pointerup: no button is down any more, so the sweep is over.
		if (move.buttons === 0) {
			stop();
			return;
		}

		if (!isSweeping) {
			if (Math.hypot(move.clientX - origin.x, move.clientY - origin.y) < sweepThreshold) return;

			isSweeping = true;
			sweep.onStart?.();
			visit(sweep.first);
		}
		const index = readPlotIndex(document.elementFromPoint(move.clientX, move.clientY));
		if (index !== null) visit(index);
	};
	const handleEnd = (end: globalThis.PointerEvent) => {
		if (end.pointerId === pointerId) stop();
	};
	function stop() {
		window.removeEventListener("pointermove", handleMove);
		window.removeEventListener("pointerup", handleEnd);
		window.removeEventListener("pointercancel", handleEnd);
	}
	window.addEventListener("pointermove", handleMove);
	window.addEventListener("pointerup", handleEnd);
	window.addEventListener("pointercancel", handleEnd);
}

/** A ripe plot, which a swipe harvests. */
export function isRipe(farm: FarmState, index: number): boolean {
	return farm.plots[index]?.status === "ready";
}

/** An empty plot, which a drag plants. */
export function isEmpty(farm: FarmState, index: number): boolean {
	return farm.plots[index]?.status === "empty";
}

/** Keeps a press that may sweep from reaching the map, so the map doesn't pan under it. */
export function stopAtField(event: PointerEvent<HTMLElement>): void {
	event.stopPropagation();
}
