import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { selectIsReconnecting, selectReadyOrders } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { BellToken } from "@/components/ui";
import { phraseStallBell } from "@/components/words";

import { moveFocusToLot, useLotArt } from "./art";
import { findArtCorner } from "./view";

export interface StallBellProps {
	/** Opens the order board, as a press on the stall does. */
	readonly onOpen: () => void;
}

/** The bell pops for this long before it goes, as the goods token does (#1054). */
const popMs = 220;

/**
 * The order stall's bell (#1275, decided in #1231): while at least one order can be delivered, a
 * ringing handbell with its middle on the stall art's upper left corner, which opens the order
 * board; when the last ready order goes, it pops away. Whether an order is ready is the store's
 * one check, the board's slips' own (MUST-12). It carries no count: the Orders tile's badge does,
 * and its name says it in words. Pattern: a container over the store's selector, the look in the
 * `BellToken` atom, as `LotGoodsToken` is over `GoodsToken`.
 */
export function StallBell({ onOpen }: StallBellProps) {
	const count = useFarm(selectReadyOrders);
	const isReconnecting = useFarm(selectIsReconnecting);
	const place = useRef<HTMLSpanElement>(null);
	const bell = useBellShown(count, place);
	if (bell.count === 0) return null;

	// Focus moves to the stall before the board opens, so the board hands it back to the stall,
	// which stays, even once the bell has popped away (WCAG 2.4.3).
	const handlePress = () => {
		moveFocusToLot(place.current);
		onOpen();
	};
	return (
		<BellPlace place={place}>
			<BellToken
				// A bell that comes back rings from the start again (#1231, the feed-ring loop).
				key={bell.appearances}
				label={phraseStallBell(bell.count)}
				motion={bell.isPopping ? "pop" : "ring"}
				isDisabled={isReconnecting}
				onPress={handlePress}
			/>
		</BellPlace>
	);
}

interface BellPlaceProps {
	readonly place: RefObject<HTMLSpanElement | null>;
	readonly children: ReactNode;
}

/**
 * The bell's middle on the stall art's corner; at the footprint's top left until the art is drawn.
 * Only there while the bell shows, so the stall measures nothing and takes no press without it.
 */
function BellPlace({ place, children }: BellPlaceProps) {
	const corner = useLotArt(place, findArtCorner);
	return (
		// The lot lets presses through (#699); the bell takes them.
		<span
			ref={place}
			data-goods-place=""
			className="absolute -translate-x-1/2 -translate-y-1/2"
			style={{ left: corner?.x ?? 0, top: corner?.y ?? 0, pointerEvents: "auto" }}
		>
			{children}
		</span>
	);
}

/**
 * The bell as shown for `count` ready orders: the last count it showed, kept through its pop once
 * none is ready, and how many times it has come, so a new bell starts its ring again.
 */
function useBellShown(count: number, place: RefObject<HTMLSpanElement | null>) {
	const [shown, setShown] = useState({ count, appearances: 0 });
	const [isPopping, setIsPopping] = useState(false);
	// Adjusted while rendering, as React advises for state that follows a value.
	if (count > 0 && (count !== shown.count || isPopping)) {
		const isNew = shown.count === 0 || isPopping;
		setShown({ count, appearances: shown.appearances + (isNew ? 1 : 0) });
		setIsPopping(false);
	}
	if (count === 0 && shown.count > 0 && !isPopping) setIsPopping(true);

	useEffect(() => {
		if (!isPopping) return;

		const timer = setTimeout(() => {
			// The bell goes: focus on it moves to the stall, not the page (WCAG 2.4.3).
			moveFocusToLot(place.current);
			setIsPopping(false);
			setShown((last) => ({ ...last, count: 0 }));
		}, popMs);
		return () => {
			clearTimeout(timer);
		};
	}, [isPopping, place]);
	return { ...shown, isPopping };
}
