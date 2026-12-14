import {
	useLayoutEffect,
	useState,
	type CSSProperties,
	type ReactNode,
	type RefObject,
} from "react";
import { createPortal } from "react-dom";

export interface LotFloatProps {
	/** The lot's box, which the card stands by. */
	readonly anchor: RefObject<HTMLElement | null>;
	/**
	 * `badge`: the card's disc (8 px plus 24 px in from its corner) on the working badge, over the
	 * lot's top right; `below`: centred 8 px under the building (the phone's head); `beside`: a
	 * cue's words rising off the building's right, a quarter down, over the open panel's scrim.
	 */
	readonly at: "badge" | "below" | "beside";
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
		const box = anchor.current?.getBoundingClientRect();
		if (box === undefined) return;

		setStyle(placeFloat(box, at));
	}, [anchor, at]);
	if (style === null) return null;

	return createPortal(
		<div
			className={at === "beside" ? "pointer-events-none fixed z-60" : "fixed z-40"}
			style={style}
		>
			{children}
		</div>,
		document.body,
	);
}

function placeFloat(box: DOMRect, at: LotFloatProps["at"]): CSSProperties {
	switch (at) {
		case "badge":
			return { left: box.right - 44, top: box.top - 56 };
		case "below":
			return { left: box.left + box.width / 2, top: box.bottom + 8, translate: "-50% 0" };
		case "beside":
			return { left: box.right - 16, top: box.top + box.height / 4, translate: "0 -100%" };
	}
}
