import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
	type RefObject,
} from "react";
import { createPortal } from "react-dom";

// A card over the map by a lot (#1144; #1263): where it stands, and a hover card's state. The
// facilities' and the pens' badges grow the same card, so it moved here at its second use.

/** The hover card stays this long after the pointer leaves, so it can cross onto the card. */
const hoverCloseMs = 300;
/** Then it shrinks back into the badge for this long before it goes: `HoverCard`'s 160 ms (#1173). */
const hoverShrinkMs = 160;

export interface LotFloatProps {
	/** The lot's box, which the card stands by. */
	readonly anchor: RefObject<HTMLElement | null>;
	/**
	 * `badge`: the card's disc (9 px in from its corner, its border and padding) on the lot's badge,
	 * as large as the map's zoom draws it (#1369); `below`: centred 8 px under the building (the
	 * phone's head); `cue`: words rising a quarter down the building, over an open panel: off its
	 * right on a phone, and over its middle on a desktop, where the panel stands beside it (#1359).
	 */
	readonly at: "badge" | "below" | "cue";
	readonly children: ReactNode;
}

/**
 * A card over the map by a lot (#1144): on the page's body, so the lots in front of this one, each
 * its own layer (`lotDepth`), never cover it. Pattern: a portal placed from the lot's box when it
 * opens, an effect for the measure (the outside world). Rejected: the card inside the lot, where a
 * nearer building's badge painted over it (found on the PR's screenshots).
 */
export function LotFloat({ anchor, at, children }: LotFloatProps) {
	const [style, setStyle] = useState<CSSProperties | null>(null);
	useLayoutEffect(() => {
		const lot = anchor.current;
		if (lot === null) return;

		setStyle(placeFloat(lot.getBoundingClientRect(), at, readMapZoom(lot)));
	}, [anchor, at]);
	if (style === null) return null;

	return createPortal(
		<div
			className={
				at === "cue"
					? "pointer-events-none fixed left-(--cue-right) z-60 -translate-y-full sm:left-(--cue-middle) sm:-translate-x-1/2"
					: "fixed z-40"
			}
			style={style}
		>
			{children}
		</div>,
		document.body,
	);
}

/** The map's zoom round `lot`: `--map-zoom`, which the map sets on its content; 1 without a map. */
function readMapZoom(lot: HTMLElement): number {
	return Number(getComputedStyle(lot).getPropertyValue("--map-zoom")) || 1;
}

function placeFloat(
	box: DOMRect,
	at: LotFloatProps["at"],
	zoom: number,
): CSSProperties & Partial<Record<"--cue-right" | "--cue-middle" | "--map-zoom", string>> {
	switch (at) {
		case "badge":
			// The badge's left edge is 36 map px in from the lot's right, its top 48 over the lot; the
			// card, off the map, draws its disc at the same zoom, so the picture never jumps (#1369).
			return {
				left: box.right - 36 * zoom - 9,
				top: box.top - 48 * zoom - 9,
				"--map-zoom": String(zoom),
			};
		case "below":
			return { left: box.left + box.width / 2, top: box.bottom + 8, translate: "-50% 0" };
		case "cue":
			// Both places, so the breakpoint stays in CSS, as the panel's own.
			return {
				"--cue-right": `${String(box.right - 16)}px`,
				"--cue-middle": `${String(box.left + box.width / 2)}px`,
				top: box.top + box.height / 4,
			};
	}
}

/**
 * The hover card's state: shown while a mouse is over the building or the card; 300 ms after it
 * leaves, closing while the card shrinks into the badge, then gone (#1173). Coming back while it
 * shrinks opens it again; opening the panel closes it at once.
 */
export function useHoverCard() {
	const [phase, setPhase] = useState<"hidden" | "shown" | "closing">("hidden");
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const clear = () => {
		if (timer.current !== null) clearTimeout(timer.current);
		timer.current = null;
	};
	useEffect(() => clear, []);

	const keep = () => {
		clear();
		setPhase("shown");
	};
	const leave = () => {
		clear();
		timer.current = setTimeout(() => {
			// A card a drag already closed stays closed (#1206).
			setPhase((phase) => (phase === "hidden" ? phase : "closing"));
			timer.current = setTimeout(() => {
				timer.current = null;
				setPhase("hidden");
			}, hoverShrinkMs);
		}, hoverCloseMs);
	};
	const close = () => {
		clear();
		setPhase("hidden");
	};
	return {
		isShown: phase !== "hidden",
		isClosing: phase === "closing",
		keep,
		leave,
		close,
		change: (isHovering: boolean) => {
			if (isHovering) keep();
			else leave();
		},
	};
}
