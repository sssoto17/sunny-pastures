import type { PointerEvent } from "react";

import type { FarmState } from "@sunny-pastures/sim";

import { readPlotIndex } from "./view";

// The field's gestures (#1091, admin 14 Dec 2026): a swipe from a ripe plot harvests every ripe plot
// it passes, and a drag from a crop bubble plants every empty plot it passes. Each plot it enters
// is one step, one action, checked on the farm the step before left; the first refusal ends it, so
// it says so once. A tap does the same for one plot, so no plot needs the gesture (WCAG 2.5.7).

/** How far a pointer travels before a press becomes a sweep, in px: the map's drag threshold. */
const sweepThreshold = 4;

/** Where the pointer of a sweep is, on the screen, and whether it is a finger (#1158). */
export interface SweepPointer {
	readonly x: number;
	readonly y: number;
	readonly isTouch: boolean;
}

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
	readonly onStart?: (at: SweepPointer) => void;
	/** Called on each move of a sweep, so what it carries follows the pointer (#1158). */
	readonly onMove?: (at: SweepPointer) => void;
	/** Called once a sweep that started ends: up, cancelled, or no button down any more. */
	readonly onEnd?: () => void;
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
	const pressed = event.currentTarget;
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

		const at = { x: move.clientX, y: move.clientY, isTouch: move.pointerType === "touch" };
		if (!isSweeping) {
			if (Math.hypot(at.x - origin.x, at.y - origin.y) < sweepThreshold) return;

			isSweeping = true;
			sweep.onStart?.(at);
			visit(sweep.first);
		}
		// Hit-test before the carried picture moves, so the move forces no style recalculation.
		const index = readPlotIndex(document.elementFromPoint(move.clientX, move.clientY));
		if (index !== null) visit(index);
		sweep.onMove?.(at);
	};
	const handleEnd = (end: globalThis.PointerEvent) => {
		if (end.pointerId === pointerId) stop();
	};
	// A touch's events stay with the element it pressed (implicit pointer capture), and a bubble
	// leaves the page as its strip closes: from then on they reach that element alone, never the
	// window, so it listens there too (#1134). While it is on the page, the window hears them.
	const handleDetached = (detached: globalThis.PointerEvent) => {
		if (pressed.isConnected) return;

		if (detached.type === "pointermove") handleMove(detached);
		else handleEnd(detached);
	};
	// A bubble's picture is an image, which a mouse would drag as the browser's own drag: that
	// cancels the pointer before the sweep plants (#1134).
	const handleDragStart = (drag: DragEvent) => {
		drag.preventDefault();
	};
	const listeners = [
		[window, "pointermove", handleMove],
		[window, "pointerup", handleEnd],
		[window, "pointercancel", handleEnd],
		[window, "dragstart", handleDragStart],
		[pressed, "pointermove", handleDetached],
		[pressed, "pointerup", handleDetached],
		[pressed, "pointercancel", handleDetached],
	] as const;
	function stop() {
		for (const [target, type, listener] of listeners) {
			target.removeEventListener(type, listener as EventListener);
		}
		if (isSweeping) sweep.onEnd?.();
	}
	for (const [target, type, listener] of listeners) {
		target.addEventListener(type, listener as EventListener);
	}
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
