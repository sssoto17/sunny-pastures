import type { PointerEvent } from "react";

import type { FarmState } from "@sunny-pastures/sim";

import type { ScreenPoint } from "@/components/ui";

import { canTakeFeed } from "./view";

// The pen's drag (#1263, decided in #1056; the field's sweep, #1091, is its model): from the feed
// bubble or a hungry animal, the feed follows the pointer, and each hungry animal it passes eats
// one. Held over the pen, it feeds at once and then every 450 ms, so a 1-portion trough feeds a
// flock in one hold, with no sim change; once all have eaten, it fills a larger trough (#1527). Each feed is one `feed`, checked on the farm the last left;
// the first refusal stops it, so it says so once. A tap feeds one, so nothing needs the drag
// (WCAG 2.5.7).

/** How far a pointer travels before a press becomes a drag, in px: the map's drag threshold. */
const dragThreshold = 4;
/** How often a feed held over the pen feeds again (motion.json, `pour`). */
const holdEveryMs = 450;

/** Where the pointer is, and whether it is a finger, which the carried feed sits above. */
export interface DragPointer extends ScreenPoint {
	readonly isTouch: boolean;
}

/** The animal a feed was meant for: its slot, and where it stands on screen. */
export interface FeedTarget {
	readonly slot: number;
	readonly at: ScreenPoint;
}

/** An animal a drag passes: its spot on the map, which it feeds once. */
export interface DragTarget extends FeedTarget {
	readonly spot: string;
}

export interface FeedDrag {
	/** The farm at the press. */
	readonly farm: FarmState;
	/** The pen's index: a hold over `[data-pen="<index>"]` feeds it. */
	readonly pen: number;
	/** The animal the press began on, fed first once the press becomes a drag; null for the bubble. */
	readonly first: DragTarget | null;
	/** One feed: the farm it leaves, or null once the sim refuses. */
	readonly step: (farm: FarmState, at: ScreenPoint, target: FeedTarget | null) => FarmState | null;
	readonly onStart: (at: DragPointer) => void;
	readonly onMove: (at: DragPointer) => void;
	/** The sim refused: the carried feed fades, and nothing more is fed. */
	readonly onRefused: () => void;
	readonly onEnd: () => void;
}

/**
 * Follows a press as a possible drag, from the capture phase, since the React Aria button under it
 * keeps its press: until it moves past the threshold it is a tap, which that button handles.
 */
export function startFeedDrag(event: PointerEvent<HTMLElement>, drag: FeedDrag): void {
	if (event.button !== 0) return;

	const { pointerId } = event;
	const origin = { x: event.clientX, y: event.clientY };
	const visited = new Set<string>();
	let { farm }: { farm: FarmState | null } = drag;
	let isDragging = false;
	let timer: ReturnType<typeof setInterval> | null = null;
	let at: DragPointer = { ...origin, isTouch: event.pointerType === "touch" };

	/** One feed; false once the sim has refused. */
	const feed = (target: FeedTarget | null): boolean => {
		if (farm === null) return false;

		farm = drag.step(farm, at, target);
		if (farm !== null) return true;

		hold(false);
		drag.onRefused();
		return false;
	};
	// Until every animal has eaten and a larger trough is full: the sim would refuse a feed past that.
	const isWanted = () => farm !== null && canTakeFeed(farm, drag.pen);
	const hold = (isOver: boolean) => {
		if (isOver === (timer !== null)) return;

		if (timer !== null) clearInterval(timer);
		timer = null;
		if (!isOver || !isWanted()) return;

		if (!feed(null)) return;

		timer = setInterval(() => {
			if (isWanted()) feed(null);
			else hold(false);
		}, holdEveryMs);
	};
	const visit = (spot: string, target: FeedTarget) => {
		// One drawn hungry may have eaten by now: a larger trough feeds several at once.
		if (visited.has(spot) || !isWanted()) return;

		visited.add(spot);
		feed(target);
	};
	const handleMove = (move: globalThis.PointerEvent) => {
		if (move.pointerId !== pointerId) return;

		if (move.buttons === 0) {
			stop();
			return;
		}

		at = { x: move.clientX, y: move.clientY, isTouch: move.pointerType === "touch" };
		if (!isDragging) {
			if (Math.hypot(at.x - origin.x, at.y - origin.y) < dragThreshold) return;

			isDragging = true;
			drag.onStart(at);
			if (drag.first !== null) visit(drag.first.spot, drag.first);
		}
		// Hit-test before the carried feed moves, so the move forces no style recalculation.
		const under = document.elementFromPoint(at.x, at.y);
		const animal = readHungryAnimal(under);
		if (animal !== null) visit(animal.spot, animal);
		const pen = under?.closest(`[data-pen="${String(drag.pen)}"]`) ?? null;
		hold(animal === null && pen !== null);
		drag.onMove(at);
	};
	const handleEnd = (end: globalThis.PointerEvent) => {
		if (end.pointerId === pointerId) stop();
	};
	// An animal is an image, which a mouse would drag as the browser's own drag: that cancels the
	// press before the feed is carried, as in the field's sweep (#1134).
	const handleDragStart = (start: DragEvent) => {
		start.preventDefault();
	};
	const listeners = [
		["pointermove", handleMove],
		["pointerup", handleEnd],
		["pointercancel", handleEnd],
		["dragstart", handleDragStart],
	] as const;
	function stop() {
		hold(false);
		for (const [type, listener] of listeners) {
			window.removeEventListener(type, listener as EventListener);
		}
		if (isDragging) drag.onEnd();
	}
	for (const [type, listener] of listeners) {
		window.addEventListener(type, listener as EventListener);
	}
}

/** The hungry animal under the pointer: its spot, and its slot as the feed's target. */
function readHungryAnimal(under: Element | null): DragTarget | null {
	const placed = under?.closest<HTMLElement>("[data-slot]") ?? null;
	const isHungry = (placed?.querySelector("[data-hungry='true']") ?? null) !== null;
	const spot = placed?.dataset["spot"];
	if (placed === null || !isHungry || spot === undefined) return null;

	const { left, top, width, height } = placed.getBoundingClientRect();
	const middle = { x: left + width / 2, y: top + height / 2 };
	return { spot, slot: Number(placed.dataset["slot"]), at: middle };
}
