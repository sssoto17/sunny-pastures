import { useMemo, useRef, type PointerEvent, type ReactNode, type RefObject } from "react";

import { currentContent } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import { useFarmPlay } from "@/client/store/context";
import { GoodPicture, MapAnimal, ThoughtBubble, type ScreenPoint } from "@/components/ui";
import { phraseFeedCue } from "@/components/words";

import type { DragTarget } from "./drag";
import { useFeeding } from "./feeding";
import { findAnimalSprite, findFeedCue, listAnimals, type AnimalLook, type FeedCue } from "./view";

/** A point in the pen lot's own box, in px from its footprint box's top left. */
interface StagePoint {
	readonly x: number;
	readonly y: number;
}

/** Where the map stands the pen's animals and its feed bubble (the map's `PenStage`, #1263). */
export interface HerdStage {
	readonly animals: readonly StagePoint[];
	readonly animalSize: number;
	readonly trough: StagePoint;
}

export interface HerdProps {
	readonly index: number;
	readonly stage: HerdStage;
	/** Short of feed, a tap on the bubble or a thought goes to the feed mill (#1056). */
	readonly onGoToMill: () => void;
	/** A press on an animal with nothing to feed opens the pen's panel, as a press on the pen does. */
	readonly onOpen: () => void;
	/** Called as a drag starts carrying the feed, and as it ends. */
	readonly onDragChange: (isDragging: boolean) => void;
}

/**
 * The pen's animals on the map and the feed bubble over its trough (#1263, decided in #1056). A
 * hungry animal is pale and thinks of its feed; a tap on it or on the bubble feeds one through
 * `useFeeding`, and the feed flies to the animal, which squashes and colours as it lands. Short of
 * feed, the thoughts and the bubble show the feed mill. Pattern: a container over the store; the
 * looks are the `MapAnimal` and `ThoughtBubble` atoms, placed by the map's stage.
 */
export function Herd({ index, stage, onGoToMill, onOpen, onDragChange }: HerdProps) {
	const { farm, now } = useFarmPlay();
	const pen = farm?.pens[index] ?? null;
	const box = useRef<HTMLDivElement>(null);
	const feeding = useFeeding(
		index,
		stage.animals.length,
		(spot) => readMiddle(box.current?.querySelector(`[data-spot="${String(spot)}"]`) ?? null),
		onDragChange,
	);
	const cue = useMemo<FeedCue>(
		() => (farm === null ? noCue : findFeedCue(farm, index)),
		[farm, index],
	);
	const animals = useMemo(
		() => (pen === null ? [] : listAnimals(pen, index, cue, now)),
		[pen, index, cue, now],
	);
	if (farm === null) return null;

	// A drag that ends on the animal it started from is no press: it opens and goes nowhere.
	const unlessDragged = (then: () => void) => () => {
		if (!feeding.isDragEnd()) then();
	};
	const feedOne = (from: Element | null, slot: number | null) => {
		// A drag that ends on what it started from is no tap as well.
		if (feeding.isDragEnd()) return;

		const at = readMiddle(from) ?? origin;
		feeding.feed(farm, at, slot === null ? null : { slot, at });
	};
	return (
		<div ref={box} className="pointer-events-none absolute inset-0">
			{animals.map((look) => (
				<HerdAnimal
					key={look.slot}
					index={index}
					look={look}
					spot={feeding.spots[look.slot] ?? look.slot}
					stage={stage}
					cue={cue}
					landed={feeding.landed[look.slot] ?? 0}
					onGoToMill={unlessDragged(onGoToMill)}
					onOpen={unlessDragged(onOpen)}
					onFeed={(element) => {
						feedOne(element, look.slot);
					}}
					onDragStart={(event, first) => {
						feeding.startDrag(event, farm, first);
					}}
				/>
			))}
			<FeedBubble
				index={index}
				cue={cue}
				trough={stage.trough}
				isCarrying={feeding.isCarrying}
				onFeed={() => {
					feedOne(box.current?.querySelector("[data-feed-bubble]") ?? null, null);
				}}
				onGoToMill={onGoToMill}
				onDragStart={(event) => {
					feeding.startDrag(event, farm, null);
				}}
			/>
			{feeding.overlay}
		</div>
	);
}

interface FeedBubbleProps {
	readonly index: number;
	readonly cue: FeedCue;
	readonly trough: StagePoint;
	readonly isCarrying: boolean;
	readonly onFeed: () => void;
	readonly onGoToMill: () => void;
	readonly onDragStart: (event: PointerEvent<HTMLElement>) => void;
}

/** The feed bubble over the trough: a tap feeds, a drag carries; short of feed it goes to the mill. */
function FeedBubble({ index, cue, trough, isCarrying, ...on }: FeedBubbleProps) {
	if (cue.state === "none") return null;

	const rule = currentContent.pens[index];
	return (
		<Placed
			at={trough}
			className="-translate-x-1/2 -translate-y-full"
			isFeedBubble
			{...(cue.state === "feed" ? { onDragStart: on.onDragStart } : {})}
		>
			<ThoughtBubble
				size="md"
				picture={<GoodPicture id={rule?.feed ?? ""} />}
				{...(cue.state === "feed"
					? {
							count: cue.inBarn,
							// The bell rests while the feed is carried: it is in hand (#1056).
							motion: isCarrying ? "rest" : "ring",
							press: { label: phraseFeedCue(rule?.id ?? "", cue.inBarn), onPress: on.onFeed },
						}
					: {
							source: <Sprite id="feedMill" alt="" />,
							press: { label: phraseFeedCue(rule?.id ?? "", null), onPress: on.onGoToMill },
						})}
			/>
		</Placed>
	);
}

interface HerdAnimalProps {
	readonly index: number;
	readonly look: AnimalLook;
	readonly spot: number;
	readonly stage: HerdStage;
	readonly cue: FeedCue;
	readonly landed: number;
	readonly onFeed: (element: Element | null) => void;
	readonly onGoToMill: () => void;
	readonly onOpen: () => void;
	readonly onDragStart: (event: PointerEvent<HTMLElement>, first: DragTarget) => void;
}

/**
 * One animal on its spot: a tap feeds it while the barn holds feed, and a drag starts from it;
 * short of feed a tap goes to the mill, and on a fed animal it opens the pen's panel.
 */
function HerdAnimal(props: HerdAnimalProps) {
	const { index, look, spot, stage, cue, landed, onFeed, onGoToMill, onOpen, onDragStart } = props;
	const box = useRef<HTMLDivElement>(null);
	const place = stage.animals[spot] ?? stage.animals.at(-1);
	if (place === undefined) return null;

	const size = stage.animalSize;
	const isThinking = look.isHungry && cue.state !== "none";
	const canFeed = isThinking && cue.state === "feed";
	const feed = () => {
		onFeed(box.current);
	};
	const thought = canFeed ? feed : onGoToMill;
	const press = isThinking ? thought : onOpen;
	const drag = (event: PointerEvent<HTMLElement>) => {
		const at = readMiddle(box.current) ?? origin;
		onDragStart(event, { slot: look.slot, spot: String(spot), at });
	};
	return (
		<Placed
			at={{ x: place.x - size / 2, y: place.y - size }}
			size={size}
			slot={look.slot}
			spot={spot}
			box={box}
			{...(canFeed ? { onDragStart: drag } : {})}
		>
			<MapAnimal
				label={look.label}
				picture={<Sprite id={findAnimalSprite(index)} alt="" />}
				isHungry={look.isHungry}
				thought={
					isThinking && <Thought index={index} slot={look.slot} isShort={cue.state === "short"} />
				}
				motionKey={landed}
				onPress={press}
			/>
		</Placed>
	);
}

interface ThoughtProps {
	readonly index: number;
	readonly slot: number;
	readonly isShort: boolean;
}

/** A hungry animal's thought: its feed, faded with the feed mill on its corner when short. */
function Thought({ index, slot, isShort }: ThoughtProps) {
	return (
		<ThoughtBubble
			size="sm"
			picture={<GoodPicture id={currentContent.pens[index]?.feed ?? ""} size="xs" />}
			{...(isShort ? { source: <Sprite id="feedMill" alt="" /> } : {})}
			motion="bob"
			offset={slot}
		/>
	);
}

interface PlacedProps {
	readonly at: StagePoint;
	readonly size?: number;
	readonly slot?: number;
	readonly spot?: number;
	readonly isFeedBubble?: boolean;
	/** A press here may become a drag that feeds: the map doesn't pan under it. */
	readonly onDragStart?: (event: PointerEvent<HTMLElement>) => void;
	readonly className?: string;
	readonly box?: RefObject<HTMLDivElement | null>;
	readonly children: ReactNode;
}

/**
 * A box at a point of the pen's stage, which takes presses: the lot's own box takes none, so its
 * sprite never covers the lots behind it (#1207).
 */
function Placed(props: PlacedProps) {
	const { at, size, slot, spot, isFeedBubble, className, box, onDragStart, children } = props;
	return (
		<div
			ref={box}
			data-slot={slot}
			data-spot={spot}
			data-keeps-press={onDragStart === undefined ? undefined : ""}
			onPointerDownCapture={onDragStart}
			data-feed-bubble={isFeedBubble}
			className={`absolute ${className ?? ""}`}
			style={{ pointerEvents: "auto", left: at.x, top: at.y, width: size, height: size }}
		>
			{children}
		</div>
	);
}

const noCue: FeedCue = { state: "none" };
const origin: ScreenPoint = { x: 0, y: 0 };

/** An element's middle on the screen; null without one. */
function readMiddle(element: Element | null): ScreenPoint | null {
	if (element === null) return null;

	const { left, top, width, height } = element.getBoundingClientRect();
	return { x: left + width / 2, y: top + height / 2 };
}
