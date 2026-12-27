import { useEffect, type RefObject } from "react";

import type { FarmState } from "@sunny-pastures/sim";

import type { Carry } from "./carried";
import { isRipe, type SweepPointer } from "./sweep";
import { readPlotIndex } from "./view";

/** The tool's width as a share of the plot's (admin, 16 Dec 2026, #1186). */
const toolShare = 0.75;

/**
 * The harvest cursor (#1174, admin 16 Dec 2026): over a ripe plot, a mouse's cursor becomes
 * the tool; a press holds it still, and the release gives the cursor back at once. It stays
 * away from the plot the release left the pointer on until the pointer has been somewhere else.
 * Touch never hovers, so it is ignored. No tool shows while the game reconnects, since nothing can
 * be harvested then.
 *
 * Pattern: one set of window listeners reading the plot under each move, so a crop that ripens
 * under the pointer, and a plot whose button is swapped or shaken there, need no case of their own.
 * Rejected: enter and leave handlers per plot, which such a swap fires again, and CSS `cursor: url()`,
 * which can't pulse.
 */
export function useHarvestTool(
	carry: Carry,
	farm: RefObject<FarmState | null>,
	isReconnecting: boolean,
): void {
	useEffect(() => {
		if (isReconnecting) return;

		let phase: "away" | "hovering" | "pressed" = "away";
		/** The plot under the pointer at its last move. */
		let over: number | null = null;
		/** The tool's width now, from the plot's on the screen, so it follows the map's zoom. */
		let size = 0;
		/** The plot a harvest's release left the pointer on, which shows no tool until it is left. */
		let spent: number | null = null;

		const putAway = () => {
			if (phase === "away") return;

			phase = "away";
			carry.end();
		};
		// Only a press that held the tool: a drag that plants leaves its crop to ripen under the pointer.
		const release = () => {
			if (phase === "pressed") spent = over;
			putAway();
		};
		const hover = (at: SweepPointer, target: EventTarget | null) => {
			if (over !== spent) spent = null;
			if (over === null || over === spent || farm.current === null || !isRipe(farm.current, over)) {
				putAway();
				return;
			}

			const width =
				target instanceof Element ? target.getBoundingClientRect().width * toolShare : size;
			if (phase === "hovering" && width === size) carry.move(at);
			else carry.holdTool(at, width);
			size = width;
			phase = "hovering";
		};
		const handleMove = (event: PointerEvent) => {
			if (event.pointerType === "touch") return;

			over = readPlotIndex(event.target instanceof Element ? event.target : null);
			const at = { x: event.clientX, y: event.clientY, isTouch: false };
			if (event.buttons !== 0) {
				if (phase !== "away") carry.move(at);
				return;
			}

			// A lost pointerup: no button is down any more, so the press is over.
			if (phase === "pressed") release();
			hover(at, event.target);
		};
		const handleDown = (event: PointerEvent) => {
			if (event.pointerType === "touch" || event.button !== 0 || phase !== "hovering") return;

			phase = "pressed";
			carry.grip();
		};
		const handleEnd = (event: PointerEvent) => {
			if (event.pointerType !== "touch") release();
		};
		// The pointer left the page: a held press still gets its pointerup, a hover gets nothing more.
		const handleLeave = () => {
			if (phase === "hovering") putAway();
		};
		const page = document.documentElement;
		// Captured, so no button under the pointer can keep an event to itself.
		window.addEventListener("pointermove", handleMove, true);
		window.addEventListener("pointerdown", handleDown, true);
		window.addEventListener("pointerup", handleEnd, true);
		window.addEventListener("pointercancel", handleEnd, true);
		page.addEventListener("pointerleave", handleLeave);
		return () => {
			window.removeEventListener("pointermove", handleMove, true);
			window.removeEventListener("pointerdown", handleDown, true);
			window.removeEventListener("pointerup", handleEnd, true);
			window.removeEventListener("pointercancel", handleEnd, true);
			page.removeEventListener("pointerleave", handleLeave);
			putAway();
		};
	}, [carry, farm, isReconnecting]);
}
