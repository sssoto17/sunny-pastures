import { CircleAlert } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { currentContent, type FarmState, type Refusal } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { useFarm } from "@/client/store/context";
import { Flight, GoodPicture, RisingWords, type ScreenPoint } from "@/components/ui";
import { phraseAnimalFed, phraseRefusal } from "@/components/words";

import { findFedSlot, placeFed } from "./view";

/** One feed on its way, from the press to the animal that eats it. */
interface FeedFlight {
	readonly key: number;
	readonly from: ScreenPoint;
	readonly to: ScreenPoint;
	readonly slot: number;
}

interface Notice {
	readonly key: number;
	readonly text: string;
	readonly at: ScreenPoint;
}

/** The animal a feed was meant for: its slot, and where it stands on screen. */
export interface FeedTarget {
	readonly slot: number;
	readonly at: ScreenPoint;
}

export interface Feeding {
	/** Each slot's spot on the map. */
	readonly spots: readonly number[];
	/** How many feeds have landed on each slot, so its squash plays again. */
	readonly landed: Readonly<Record<number, number>>;
	/**
	 * One `feed` on `farm`, dry-run first (MUST-12): the farm it leaves, or null once the sim
	 * refuses, which rises over `from` and the live region says. `target` is the animal pressed or
	 * passed; without one, the feed flies to whichever animal the sim fed.
	 */
	readonly feed: (
		farm: FarmState,
		from: ScreenPoint,
		target: FeedTarget | null,
	) => FarmState | null;
	/** The flights, the refusal's words and the live region, for the herd to draw. */
	readonly overlay: ReactNode;
}

/**
 * The pen's one place to feed and to say what happened (#1263, decided in #1056): a tap on an
 * animal or the bubble, and later a drag or a hold, each send the sim's own `feed` through here.
 * The sim feeds the first idle animal; the one meant swaps spots with it, so the player sees the
 * animal they pressed eat. Pattern: a hook over the store's `act`, as the field's provider is for
 * the plots; `findSpot` reads an animal's place on screen, which only the herd's layout knows.
 */
export function useFeeding(
	index: number,
	size: number,
	findSpot: (spot: number) => ScreenPoint | null,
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
	const key = useRef(0);
	const rule = currentContent.pens[index];
	const nextKey = () => (key.current += 1);
	const refuse = (refusal: Refusal, at: ScreenPoint) => {
		const text = phraseRefusal(refusal);
		setNotice({ key: nextKey(), text, at });
		setAnnouncement(text);
	};
	const feed: Feeding["feed"] = (farm, from, target) => {
		const action = { type: "feed", pen: index } as const;
		const tried = checkAction(farm, action);
		if (!tried.ok) refuse(tried.refusal, from);
		if (!tried.ok || isReconnecting) return null;

		act(action);
		const fed = findFedSlot(farm.pens[index] ?? emptyPen, tried.state.pens[index] ?? emptyPen);
		if (fed === null) return tried.state;

		placed.current = target === null ? placed.current : placeFed(placed.current, target.slot, fed);
		setSpots(placed.current);
		setAnnouncement(phraseAnimalFed(rule?.id ?? "", fed));
		const to = target?.at ?? findSpot(placed.current[fed] ?? fed);
		if (to !== null) setFlights((all) => [...all, { key: nextKey(), from, to, slot: fed }]);
		return tried.state;
	};
	const land = (flight: FeedFlight) => {
		setFlights((all) => all.filter((each) => each !== flight));
		setLanded((all) => ({ ...all, [flight.slot]: (all[flight.slot] ?? 0) + 1 }));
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
			    the refusal's words over the press, fixed, so the lots in front never cover them. */}
			{createPortal(
				<>
					<p aria-live="polite" data-react-aria-top-layer="true" className="sr-only">
						{announcement}
					</p>
					{notice !== null && <Rising key={notice.key} notice={notice} />}
				</>,
				document.body,
			)}
		</>
	);
	return { spots, landed, feed, overlay };
}

const emptyPen = { trough: 0, animals: [], products: 0 } as const;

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
