import {
	createContext,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type FocusEvent,
	type PointerEvent,
	type ReactNode,
	type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { GoodPicture, RingBadge } from "@/components/ui";

// A card over the map by a lot (#1144; #1263): where it stands, and a hover card's state. The
// facilities' and the pens' badges grow the same card, so it moved here at its second use, and the
// badge it grows from followed (#1369).

/** The hover card stays this long after the pointer leaves, so it can cross onto the card. */
const hoverCloseMs = 300;
/** Then it shrinks back into the badge for this long before it goes: `HoverCard`'s 160 ms (#1173). */
const hoverShrinkMs = 160;

export interface LotFloatProps {
	/** The lot's box, which the card stands by. */
	readonly anchor: RefObject<HTMLElement | null>;
	/**
	 * `badge`: the card's disc (9 px in from its corner, its border and padding) on the lot's `LotBadge`,
	 * as large as the badge (#1369); `below`: centred 8 px under the building (the
	 * phone's head); `cue`: words rising a quarter down the building, over an open panel: off its
	 * right on a phone, and over its middle on a desktop, where the panel stands beside it (#1359).
	 */
	readonly at: "badge" | "below" | "cue";
	readonly children: ReactNode;
}

/**
 * A card over the map by a lot (#1144): on the page's body, so the lots in front of this one, each
 * its own layer (`lotDepth`), never cover it. A card on a badge follows it as the camera moves, since
 * a lot with keyboard focus keeps its card while the keys pan and zoom the map (#1369). Pattern: a
 * portal placed from the lot's box, an effect for the measure (the outside world). Rejected: the card inside the lot, where a
 * nearer building's badge painted over it (found on the PR's screenshots).
 */
export function LotFloat({ anchor, at, children }: LotFloatProps) {
	const [style, setStyle] = useState<CSSProperties | null>(null);
	useLayoutEffect(() => {
		const lot = anchor.current;
		if (lot === null) return;

		const place = () => {
			setStyle(placeFloat(lot.getBoundingClientRect(), at, readMapZoom(lot)));
		};
		place();
		// The camera moves the map's content through its style, `--map-zoom` with it.
		const content = at === "badge" ? lot.closest('[style*="--map-zoom"]') : null;
		if (content === null) return;

		const observer = new MutationObserver(place);
		observer.observe(content, { attributeFilter: ["style"] });
		return () => {
			observer.disconnect();
		};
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
	// As the badge's own `scale`: it shrinks with the map, and grows no further than 48 px (#1558).
	const badgeZoom = Math.min(1, zoom);
	switch (at) {
		case "badge":
			// The badge's middle is 12 map px in from the lot's right and 24 over the lot; the card, off
			// the map, draws its disc at the badge's zoom, so the picture never jumps (#1369).
			return {
				left: box.right - 12 * zoom - 24 * badgeZoom - 9,
				top: box.top - 24 * zoom - 24 * badgeZoom - 9,
				"--map-zoom": String(badgeZoom),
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

export interface LotOverlayPlaceProps {
	/** The map's layer over every lot and prop; null until it mounts. */
	readonly layer: HTMLElement | null;
	/** The top edge of the lot's box, in the map's px, which the badge or time pill stands on. */
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly children: ReactNode;
}

const overlayPlaceContext = createContext<Omit<LotOverlayPlaceProps, "children"> | null>(null);

/**
 * Where the `LotOverlay` of the lot inside it draws: in the map's layer over every lot and prop, on
 * the lot's top edge. In the lot's own box a prop at the lot's depth, or a nearer lot, painted over
 * it (the dairy's milk cans, #1508; the crops sign, #1555). Pattern: a provider the map sets round
 * each lot, so the facilities, pens and plots pass nothing on. Rejected: the badge on the page's
 * body, as `LotFloat` is, which would have to follow every move of the camera.
 */
export function LotOverlayPlace({ layer, x, y, width, children }: LotOverlayPlaceProps) {
	const place = useMemo(() => ({ layer, x, y, width }), [layer, x, y, width]);
	return <overlayPlaceContext.Provider value={place}>{children}</overlayPlaceContext.Provider>;
}

interface LotOverlayProps {
	/** Names the lot to a hit test, as its own box would. */
	readonly names?: Readonly<Record<`data-${string}`, number>>;
	readonly children: ReactNode;
}

/** A box as wide as the lot, on its top edge, over every lot and prop; it takes no presses. */
export function LotOverlay({ names, children }: LotOverlayProps) {
	const place = useContext(overlayPlaceContext);
	if (!place?.layer) return null;

	return createPortal(
		<span
			{...names}
			className="absolute"
			style={{ left: place.x, top: place.y, width: place.width }}
		>
			{children}
		</span>,
		place.layer,
	);
}

export interface LotBadgeProps {
	readonly kind: "facility" | "pen";
	/** The facility's or pen's index, in content order. */
	readonly index: number;
	/** The good on its way. */
	readonly good: string;
	/** How far it is, from 0 to 1. */
	readonly progress: number;
	readonly hover: HoverCardState;
	/** Opens the lot's panel, as a press on the lot does. */
	readonly onPress: () => void;
}

/**
 * A lot's badge, over its top right (#1055, #1263): the good on its way, ringed by its progress. A
 * mouse on it, and nowhere else on the lot, opens the hover card (#1369); a touch or a held button
 * (the map dragged, #1206; a feed carried, #1263) opens none. Its box stays under the open card, so
 * the pointer's leave always closes it. A press opens the panel; it is no button of its own, since
 * the lot's button already opens it by keyboard. Pattern: a presentational component over
 * `useHoverCard`'s state. Rejected: the card opening from the whole lot, which opened and closed it
 * as the pointer crossed a pen. It draws in a `LotOverlay`, outside the lot's box, so
 * `data-facility` and `data-pen` name its lot to a hit test (a feed held over it feeds the pen).
 */
export function LotBadge({ kind, index, good, progress, hover, onPress }: LotBadgeProps) {
	const handleEnter = (event: PointerEvent) => {
		if (event.pointerType !== "touch" && event.buttons === 0) hover.keep();
	};
	return (
		<LotOverlay names={{ [`data-${kind}`]: index }}>
			<span
				{...{ [`data-${kind}-badge`]: "" }}
				data-takes-press=""
				className="absolute right-0 bottom-full size-12 translate-x-1/4 cursor-pointer rounded-full [scale:min(1,calc(1/var(--map-zoom,1)))]"
				// The map's layer takes no presses; the badge does.
				style={{ pointerEvents: "auto" }}
				onClick={onPress}
				onPointerEnter={handleEnter}
				onPointerLeave={hover.leave}
			>
				{!hover.isShown && (
					<RingBadge picture={<GoodPicture id={good} size="xs" />} progress={progress} />
				)}
			</span>
		</LotOverlay>
	);
}

export type HoverCardState = ReturnType<typeof useHoverCard>;

/** The lot's button's own focus handlers, which the map sets. */
export interface LotFocusProps {
	readonly onFocus?: (event: FocusEvent) => void;
	readonly onBlur?: (event: FocusEvent) => void;
}

/**
 * The hover card's state: shown while a mouse is over the badge or the card; 300 ms after it
 * leaves, closing while the card shrinks into the badge, then gone (#1173). Coming back while it
 * shrinks opens it again; opening the panel, or Escape (WCAG 1.4.13), closes it at once.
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
	const isShown = phase !== "hidden";
	useEffect(() => {
		if (!isShown) return;

		const handleKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setPhase("hidden");
		};
		document.addEventListener("keydown", handleKey, true);
		return () => {
			document.removeEventListener("keydown", handleKey, true);
		};
	}, [isShown]);
	return {
		isShown,
		isClosing: phase === "closing",
		keep,
		leave,
		close,
		/**
		 * The lot's button's focus handlers (#1369): keyboard focus moving onto a lot with a badge
		 * shows the card, as a mouse on the badge does. Focus a closing panel hands back comes from
		 * no element, or from the panel, inert as it fades (#1412), and shows none: the map may still
		 * be gliding.
		 */
		followFocus: (button: LotFocusProps, hasBadge: boolean) => ({
			onFocus: (event: FocusEvent) => {
				button.onFocus?.(event);
				const isFromPage = event.relatedTarget?.closest("[inert]") === null;
				const isMove = isFromPage && event.target.matches(":focus-visible");
				if (hasBadge && isMove) keep();
			},
			onBlur: (event: FocusEvent) => {
				button.onBlur?.(event);
				leave();
			},
		}),
	};
}
