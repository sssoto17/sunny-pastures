import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { CarriedGood } from "@/components/ui";

import type { SweepPointer } from "./sweep";

/**
 * What a drag from a crop bubble carries (#1158, admin 14 Dec 2026): the crop's picture follows the
 * pointer in place of the cursor until the drag ends. The field holds it, since the strip the drag
 * started in closes as it starts.
 */
export interface Carry {
	readonly start: (good: string, at: SweepPointer) => void;
	readonly move: (at: SweepPointer) => void;
	/** The drag stopped acting: the picture says so once. */
	readonly refuse: () => void;
	readonly end: () => void;
}

interface Held {
	readonly good: string;
	readonly isTouch: boolean;
	readonly isRefused: boolean;
}

/** How far above a finger the picture sits, in px, so the finger doesn't cover it. */
const fingerGap = 24;

/**
 * The carry and what it draws, a portal on the body over the map. Pattern: each move writes the
 * picture's `transform` straight from the pointer event, so following it re-renders nothing;
 * rejected: the point in state, a render per pointer move. `pointer-events: none` keeps the plots
 * under it for the sweep's `elementFromPoint`, and it is hidden from assistive tech: the field's
 * live region says what was planted.
 */
export function useCarry(): { readonly carry: Carry; readonly carried: ReactNode } {
	const [held, setHeld] = useState<Held | null>(null);
	const box = useRef<HTMLSpanElement>(null);
	const at = useRef<SweepPointer | null>(null);
	const place = useCallback(() => {
		if (at.current === null || box.current === null) return;

		box.current.style.transform = placeCarried(at.current);
	}, []);
	// The first frame's place, once the portal is in the page.
	useLayoutEffect(place, [held, place]);
	// A mouse's cursor gives way to the picture (globals.css), until the drag ends however it ends.
	const isCursorHidden = held !== null && !held.isTouch;
	useEffect(() => {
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
				setHeld({ good, isTouch: point.isTouch, isRefused: false });
			},
			move: (point) => {
				at.current = point;
				place();
			},
			refuse: () => {
				setHeld((current) => current && { ...current, isRefused: true });
			},
			end: () => {
				at.current = null;
				setHeld(null);
			},
		}),
		[place],
	);

	const carried =
		held !== null &&
		createPortal(
			<span
				ref={box}
				aria-hidden
				data-carried={held.good}
				className="pointer-events-none fixed top-0 left-0 z-50 will-change-transform"
			>
				<CarriedGood id={held.good} isRefused={held.isRefused} />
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
