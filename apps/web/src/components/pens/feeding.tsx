import { CircleAlert } from "lucide-react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { currentContent, type FarmState, type Refusal } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { useFarm } from "@/client/store/context";
import { CarriedGood, Flight, GoodPicture, RisingWords, type ScreenPoint } from "@/components/ui";
import { phraseAnimalFed, phraseRefusal, phraseStoredFeed } from "@/components/words";

import { startFeedDrag, type DragPointer, type DragTarget, type FeedTarget } from "./drag";
import { findFedSlot, findStoredFeed, placeFed } from "./view";

/** One feed on its way, from the press to the animal that eats it, or to the trough it fills. */
interface FeedFlight {
	readonly key: number;
	readonly from: ScreenPoint;
	readonly to: ScreenPoint;
	/** The animal's slot; null for the trough. */
	readonly slot: number | null;
}

interface Notice {
	readonly key: number;
	readonly text: string;
	readonly at: ScreenPoint;
}

export interface Feeding {
	/** Each slot's spot on the map. */
	readonly spots: readonly number[];
	/** How many feeds have landed on each spot, so the animal there squashes again. */
	readonly landed: Readonly<Record<number, number>>;
	/**
	 * One `feed` on `farm`, dry-run first (MUST-12): the farm it leaves, or null once the sim
	 * refuses, which rises over `from` and the live region says. `target` is the animal pressed or
	 * passed; without one, the feed flies to whichever animal the sim fed, or to the trough if none ate.
	 */
	readonly feed: (
		farm: FarmState,
		from: ScreenPoint,
		target: FeedTarget | null,
	) => FarmState | null;
	/**
	 * Follows a press on the bubble or a hungry animal (`first`) as a possible drag on `farm`. A
	 * press that became a drag ends without its tap: `isDragEnd` says so once.
	 */
	readonly startDrag: (
		event: PointerEvent<HTMLElement>,
		farm: FarmState,
		first: DragTarget | null,
	) => void;
	readonly isDragEnd: () => boolean;
	/** Whether a drag carries the feed now. */
	readonly isCarrying: boolean;
	/** The flights, the carried feed, the refusal's words and the live region, for the herd. */
	readonly overlay: ReactNode;
}

/** The feed a drag carries: whether it sits above a finger, and whether the sim refused it. */
interface Carried {
	readonly isTouch: boolean;
	readonly isRefused: boolean;
}

/**
 * The pen's one place to feed and to say what happened (#1263, decided in #1056): a tap on an
 * animal or the bubble, a drag across the animals and a hold over the pen each send the sim's own
 * `feed` through here. The sim feeds the first idle animal; the one meant swaps spots with it, so
 * the player sees the animal they pressed eat. Pattern: a hook over the store's `act`, as the
 * field's provider is for the plots; `findSpot` reads an animal's place on screen, or the trough's
 * for null, which only the herd's layout knows, and `onDragChange` hears a drag start and end.
 */
export function useFeeding(
	index: number,
	size: number,
	findSpot: (spot: number | null) => ScreenPoint | null,
	onDragChange: (isDragging: boolean) => void,
): Feeding {
	const act = useFarm((s) => s.act);
	const isReconnecting = useFarm((s) => s.isReconnecting);
	const [spots, setSpots] = useState<readonly number[]>(() =>
		Array.from({ length: size }, (_, i) => i),
	);
	const placed = useRef(spots);
	const [landed, setLanded] = useState<Readonly<Record<number, number>>>({});
	const [flights, setFlights] = useState<readonly FeedFlight[]>([]);
	const [notice, setNotice] = useState<Notice | null>(null);
	const [announcement, setAnnouncement] = useState("");
	const [carried, setCarried] = useState<Carried | null>(null);
	const carriedBox = useRef<HTMLSpanElement>(null);
	const wasDragged = useRef(false);
	const key = useRef(0);
	const rule = currentContent.pens[index];
	const nextKey = () => (key.current += 1);
	const refuse = (refusal: Refusal, at: ScreenPoint) => {
		const text = phraseRefusal(refusal);
		setNotice({ key: nextKey(), text, at });
		setAnnouncement(text);
	};
	/** Says what the trough holds after a feed no animal ate, and flies it there (#1527). */
	const fillTrough = (farm: FarmState, from: ScreenPoint) => {
		const stored = findStoredFeed(farm.pens[index] ?? emptyPen, index);
		if (stored !== null) setAnnouncement(phraseStoredFeed(rule?.id ?? "", stored));
		const to = findSpot(null);
		if (to !== null) setFlights((all) => [...all, { key: nextKey(), from, to, slot: null }]);
	};
	const feed: Feeding["feed"] = (farm, from, target) => {
		const action = { type: "feed", pen: index } as const;
		const tried = checkAction(farm, action);
		if (!tried.ok) refuse(tried.refusal, from);
		if (!tried.ok || isReconnecting) return null;

		act(action);
		const fed = findFedSlot(farm.pens[index] ?? emptyPen, tried.state.pens[index] ?? emptyPen);
		if (fed === null) {
			fillTrough(tried.state, from);
			return tried.state;
		}

		placed.current = target === null ? placed.current : placeFed(placed.current, target.slot, fed);
		setSpots(placed.current);
		setAnnouncement(phraseAnimalFed(rule?.id ?? "", fed));
		const to = target?.at ?? findSpot(placed.current[fed] ?? fed);
		if (to !== null) setFlights((all) => [...all, { key: nextKey(), from, to, slot: fed }]);
		return tried.state;
	};
	const land = (flight: FeedFlight) => {
		setFlights((all) => all.filter((each) => each !== flight));
		if (flight.slot === null) return;

		// Its animal stands where the swap put it: a fed one never swaps again before it has eaten.
		const spot = placed.current[flight.slot] ?? flight.slot;
		setLanded((all) => ({ ...all, [spot]: (all[spot] ?? 0) + 1 }));
	};

	const overlay = (
		<>
			{flights.map((flight) => (
				<Flight
					key={flight.key}
					from={flight.from}
					to={flight.to}
					pieces={[<GoodPicture key="feed" id={rule?.feed ?? ""} size="sm" />]}
					onLand={() => {
						land(flight);
					}}
				/>
			))}
			{/* On the body: the live region, always in the page, so a screen reader hears what a feed
			    did (BASE-03), with React Aria's top-layer mark, so an open popover doesn't hide it; and
			    the refusal's words over the press and the carried feed, fixed, so the lots in front never cover them. */}
			{createPortal(
				<>
					<p aria-live="polite" data-react-aria-top-layer="true" className="sr-only">
						{announcement}
					</p>
					{notice !== null && <Rising key={notice.key} notice={notice} />}
					{carried !== null && (
						<span
							ref={carriedBox}
							aria-hidden
							data-carried={rule?.feed}
							className="pointer-events-none fixed top-0 left-0 z-50 will-change-transform"
						>
							<CarriedGood id={rule?.feed ?? ""} isRefused={carried.isRefused} />
						</span>
					)}
				</>,
				document.body,
			)}
		</>
	);
	const place = (at: DragPointer) => {
		if (carriedBox.current !== null) carriedBox.current.style.transform = placeCarried(at);
	};
	const startDrag: Feeding["startDrag"] = (event, farm, first) => {
		wasDragged.current = false;
		startFeedDrag(event, {
			farm,
			pen: index,
			first,
			step: feed,
			onStart: (at) => {
				wasDragged.current = true;
				onDragChange(true);
				setCarried({ isTouch: at.isTouch, isRefused: false });
				requestAnimationFrame(() => {
					place(at);
				});
			},
			onMove: place,
			onRefused: () => {
				setCarried((now) => (now === null ? null : { ...now, isRefused: true }));
			},
			onEnd: () => {
				setCarried(null);
				onDragChange(false);
				// The button's press, if it ended on one, has run by now: a later key press feeds.
				setTimeout(() => {
					wasDragged.current = false;
				}, 0);
			},
		});
	};
	const isDragEnd = () => {
		const hasDragged = wasDragged.current;
		wasDragged.current = false;
		return hasDragged;
	};
	return { spots, landed, feed, startDrag, isDragEnd, isCarrying: carried !== null, overlay };
}

const emptyPen = { trough: 0, animals: [], products: 0 } as const;

/** How far above a finger the carried feed sits, in px, so the finger doesn't cover it (#1158). */
const fingerGap = 24;

/** The carried feed's place: centred on a mouse, above a finger. */
function placeCarried({ x, y, isTouch }: DragPointer): string {
	const lift = isTouch ? `calc(-100% - ${String(fingerGap)}px)` : "-50%";
	return `translate(${String(x)}px, ${String(y)}px) translate(-50%, ${lift})`;
}

/** A refusal's words, rising once over where the feed was pressed or carried. */
function Rising({ notice }: { readonly notice: Notice }) {
	return (
		<span
			className="pointer-events-none fixed z-40 -translate-x-1/2 -translate-y-full"
			style={{ left: notice.at.x, top: notice.at.y }}
		>
			<RisingWords tone="danger" icon={<CircleAlert aria-hidden size={16} />}>
				{notice.text}
			</RisingWords>
		</span>
	);
}
