import {
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
	type RefObject,
} from "react";
import { createPortal } from "react-dom";

import type { FarmState } from "@sunny-pastures/sim";

import type { SpriteId } from "@/client/sprites";
import { CarriedGood, ToolCursor } from "@/components/ui";

import type { SweepPointer } from "./sweep";
import { useHarvestTool } from "./tool";

/**
 * What the pointer carries over the field in place of the cursor: the crop's picture during a drag
 * from a crop bubble (#1158, admin 14 Dec 2026), or the harvest tool over a ripe plot (#1174). The
 * field holds it, since the strip a drag started in closes as it starts.
 */
export interface Carry {
	readonly start: (good: string, at: SweepPointer) => void;
	/** The pointer is over a ripe plot: the harvest tool shows, pulsing, `size` px wide. */
	readonly holdTool: (at: SweepPointer, size: number) => void;
	/** A press began with the tool showing: it stops pulsing. */
	readonly grip: () => void;
	readonly move: (at: SweepPointer) => void;
	/** The drag stopped acting: the picture says so once. */
	readonly refuse: () => void;
	readonly end: () => void;
}

type Held =
	| {
			readonly kind: "good";
			readonly id: string;
			readonly isTouch: boolean;
			readonly isRefused: boolean;
	  }
	| {
			readonly kind: "tool";
			readonly id: SpriteId;
			readonly size: number;
			readonly isTouch: false;
			readonly isPulsing: boolean;
	  };

/** The tool a harvest shows, by sprite id (#1186). */
const harvestTool = "pitchfork";

/** How far above a finger the picture sits, in px, so the finger doesn't cover it. */
const fingerGap = 24;

/**
 * The carry and what it draws, a portal on the body over the map. Pattern: each move writes the
 * picture's `transform` straight from the pointer event, so following it re-renders nothing;
 * rejected: the point in state, a render per pointer move. `pointer-events: none` keeps the plots
 * under it for the sweep's `elementFromPoint`, and it is hidden from assistive tech: the field's
 * live region says what was planted. `farm` is the predicted farm, read as the pointer moves.
 */
export function useCarry(
	farm: RefObject<FarmState | null>,
	isReconnecting: boolean,
): { readonly carry: Carry; readonly carried: ReactNode } {
	const [held, setHeld] = useState<Held | null>(null);
	const box = useRef<HTMLSpanElement>(null);
	const at = useRef<SweepPointer | null>(null);
	const place = useCallback(() => {
		if (at.current === null || box.current === null) return;

		box.current.style.transform = placeCarried(at.current);
	}, []);
	// The first frame's place, once the portal is in the page.
	useLayoutEffect(place, [held, place]);
	// A mouse's cursor gives way to the picture (globals.css) until it is put down, however the press
	// ends.
	const isCursorHidden = held !== null && !held.isTouch;
	// A layout effect, so the two swap in one frame.
	useLayoutEffect(() => {
		if (!isCursorHidden) return;

		const root = document.documentElement;
		root.setAttribute("data-carrying", "");
		return () => {
			root.removeAttribute("data-carrying");
		};
	}, [isCursorHidden]);

	const carry = useMemo<Carry>(
		() => ({
			start: (good, point) => {
				at.current = point;
				setHeld({ kind: "good", id: good, isTouch: point.isTouch, isRefused: false });
			},
			holdTool: (point, size) => {
				at.current = point;
				setHeld({ kind: "tool", id: harvestTool, size, isTouch: false, isPulsing: true });
			},
			grip: () => {
				setHeld((current) =>
					current?.kind === "tool" ? { ...current, isPulsing: false } : current,
				);
			},
			move: (point) => {
				at.current = point;
				place();
			},
			refuse: () => {
				setHeld((current) =>
					current?.kind === "good" ? { ...current, isRefused: true } : current,
				);
			},
			end: () => {
				at.current = null;
				setHeld(null);
			},
		}),
		[place],
	);

	useHarvestTool(carry, farm, isReconnecting);

	const carried =
		held !== null &&
		createPortal(
			<span
				ref={box}
				aria-hidden
				data-carried={held.id}
				className="pointer-events-none fixed top-0 left-0 z-50 will-change-transform"
			>
				{held.kind === "good" ? (
					<CarriedGood id={held.id} isRefused={held.isRefused} />
				) : (
					<ToolCursor id={held.id} size={held.size} isPulsing={held.isPulsing} />
				)}
			</span>,
			document.body,
		);
	return { carry, carried };
}

/** The picture's place: centred on a mouse, above a finger. */
function placeCarried({ x, y, isTouch }: SweepPointer): string {
	const lift = isTouch ? `calc(-100% - ${String(fingerGap)}px)` : "-50%";
	return `translate(${String(x)}px, ${String(y)}px) translate(-50%, ${lift})`;
}
