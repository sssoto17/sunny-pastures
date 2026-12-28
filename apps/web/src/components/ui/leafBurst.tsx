import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Leaves } from "./crate";
import { dropLandMs } from "./dropIn";
import type { ScreenPoint } from "./flight";
import { RisingWords } from "./risingWords";

export interface LeafBurstProps {
	/** Where the new piece lands, on the screen. */
	readonly at: ScreenPoint;
	/** A picture before the words, hidden from assistive tech as they are. */
	readonly icon?: ReactNode;
	/** What was gained, in a word or two: "+1 chicken". */
	readonly children: ReactNode;
	/** Called once the last leaf has fallen. */
	readonly onDone: () => void;
}

/** The last leaf has fallen this long after the piece lands. */
const leavesMs = 2200;

/**
 * The level-up's leaves in small, thrown up as a `dropIn` piece lands, with what was gained rising
 * out of them (#1527). Fixed to the viewport in a portal, over the panel's scrim, so it shows from a
 * phone's sheet. Decoration only: the caller says the same in words. Change its `key` to play it
 * again. Pattern: a composition of `Leaves` and `RisingWords`, ended by a timer as `CoinFountain`.
 */
export function LeafBurst({ at, icon, children, onDone }: LeafBurstProps) {
	const [hasLanded, setHasLanded] = useState(false);
	// An effect event, so a parent's new `onDone` on each render doesn't restart the timers.
	const handleDone = useEffectEvent(onDone);
	useEffect(() => {
		const land = setTimeout(() => {
			setHasLanded(true);
		}, dropLandMs);
		const done = setTimeout(handleDone, dropLandMs + leavesMs);
		return () => {
			clearTimeout(land);
			clearTimeout(done);
		};
	}, []);
	if (!hasLanded) return null;

	return createPortal(
		<span aria-hidden data-burst="" className="pointer-events-none fixed inset-0 z-60">
			<Leaves at={at} size="sm" />
			<span
				className="absolute -translate-x-1/2 -translate-y-full pb-10"
				style={{ left: at.x, top: at.y }}
			>
				<RisingWords icon={icon}>{children}</RisingWords>
			</span>
		</span>,
		document.body,
	);
}
