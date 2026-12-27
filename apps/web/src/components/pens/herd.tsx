import { useMemo, useRef, useState, type PointerEvent } from "react";

import { currentContent, type FarmState } from "@sunny-pastures/sim";

import { findArtUrl } from "@/client/art";
import { Sprite, type SpriteId } from "@/client/sprites";
import { selectPen } from "@/client/store";
import { useFarm, useProvidedFarm } from "@/client/store/context";
import {
	FillCount,
	GoodPicture,
	MapAnimal,
	SheetSprite,
	ThoughtBubble,
	Walker,
	type ScreenPoint,
	type Walk,
} from "@/components/ui";
import { phraseFeedCue, phraseFillCue } from "@/components/words";

import type { DragTarget } from "./drag";
import { useFeeding } from "./feeding";
import {
	findAnimalSheets,
	findAnimalSprite,
	findStoredFeed,
	labelAnimal,
	listAnimals,
	selectFeedCue,
	type AnimalLook,
	type FeedCue,
} from "./view";

/** A point in the pen lot's own box, in px from its footprint box's top left. */
interface StagePoint {
	readonly x: number;
	readonly y: number;
}

/** An animal's spot: its drawn width and height in px, and how it moves. */
interface HerdSpot {
	/** Its sheets' kind: `findAnimalSheets`' key. */
	readonly kind: string;
	readonly size: number;
	/** How far into its sheets' loop it starts, as a share of it. */
	readonly offset: number;
	/** Its loop of rests and walks in the pen, from its spot and back (#1321). */
	readonly route: Walk;
}

/** Where the map stands the pen's animals and its feed bubble (the map's `PenStage`, #1263). */
export interface HerdStage {
	/** One spot per animal it shows, at most: an animal past them isn't drawn (#1320). */
	readonly animals: readonly HerdSpot[];
	readonly trough: StagePoint;
}

export interface HerdProps {
	readonly index: number;
	readonly stage: HerdStage;
	/**
	 * Opens the pen's panel, as a press on the pen does: a press on a fed animal, or, short of feed,
	 * on a hungry one or the bubble (#1371).
	 */
	readonly onOpen: () => void;
	/** Called as a drag starts carrying the feed, and as it ends. */
	readonly onDragChange: (isDragging: boolean) => void;
}

/**
 * The pen's animals on the map and the feed bubble over its trough (#1263, decided in #1056). A
 * hungry animal thinks of its feed; a tap on it or on the bubble feeds one through
 * `useFeeding`, and the feed flies to the animal, which squashes as it lands. Short of
 * feed, their feed fades and a tap opens the pen's panel, which says where it comes from (#1371;
 * nothing on the map shows the feed mill). A larger trough shows what it stores, and its bubble,
 * at rest, fills it once every animal has eaten (#1527). Pattern: a container over the store; the
 * looks are the `MapAnimal` and `ThoughtBubble` atoms, placed by the map's stage. Each animal plays
 * its sheets from the art (`SheetSprite`, #1320), and the herd stacks them by their feet.
 */
export function Herd({ index, stage, onOpen, onDragChange }: HerdProps) {
	// Its pen's slice and its cue, memoised, never the clock: a tick that changes neither draws
	// nothing again, and each fed animal's time left is its own clock leaf. A feed reads the farm
	// as it is at the press, without a subscription.
	const withFarm = useWithFarm();
	const pen = useFarm(useMemo(() => selectPen(index), [index]));
	const findCue = useMemo(() => selectFeedCue(index), [index]);
	const cue = useFarm((s) => findCue(s.predicted));
	const box = useRef<HTMLDivElement>(null);
	const feeding = useFeeding(
		index,
		stage.animals.length,
		(spot) => {
			const at = spot === null ? "[data-stored-feed]" : `[data-spot="${String(spot)}"]`;
			return readMiddle(box.current?.querySelector(at) ?? null);
		},
		onDragChange,
	);
	// Up to one per spot, the most the pen shows (#1320).
	const animals = useMemo(
		() => (pen === null ? [] : listAnimals(pen, index, cue).slice(0, stage.animals.length)),
		[pen, index, cue, stage.animals.length],
	);
	if (pen === null) return null;

	const stored = findStoredFeed(pen, index);
	// By spot, not slot: a feed's swap changes who walks a route, and moves no node, which would
	// start its walk again and drop its focus (#1321).
	const walking = animals
		.map((look) => ({ look, spot: feeding.spots[look.slot] ?? look.slot }))
		.sort((a, b) => a.spot - b.spot);
	// A drag that ends on the animal or bubble it started from is no press: it opens nothing.
	const openPanel = () => {
		if (!feeding.isDragEnd()) onOpen();
	};
	const feedOne = (from: Element | null, slot: number | null) => {
		// A drag that ends on what it started from is no tap as well.
		if (feeding.isDragEnd()) return;

		const at = readMiddle(from) ?? origin;
		withFarm((farm) => {
			feeding.feed(farm, at, slot === null ? null : { slot, at });
		});
	};
	const dragFrom = (event: PointerEvent<HTMLElement>, first: DragTarget | null) => {
		withFarm((farm) => {
			feeding.startDrag(event, farm, first);
		});
	};
	return (
		<div ref={box} className="pointer-events-none absolute inset-0">
			{/* Its own stack, so the animals sort by their feet under the bubble and the lot's token. */}
			<div className="absolute inset-0 isolate">
				{walking.map(({ look, spot }) => (
					<HerdAnimal
						key={spot}
						index={index}
						look={look}
						spot={spot}
						stage={stage}
						cue={cue}
						landed={feeding.landed[spot] ?? 0}
						onOpen={openPanel}
						onFeed={(element) => {
							feedOne(element, look.slot);
						}}
						onDragStart={dragFrom}
					/>
				))}
			</div>
			{stored !== null && (
				<span
					data-stored-feed
					className="absolute -translate-x-1/2"
					style={{ left: stage.trough.x, top: stage.trough.y }}
				>
					<FillCount value={stored.portions} max={stored.capacity} />
				</span>
			)}
			<FeedBubble
				index={index}
				cue={cue}
				trough={stage.trough}
				isCarrying={feeding.isCarrying}
				onFeed={() => {
					feedOne(box.current?.querySelector("[data-feed-bubble]") ?? null, null);
				}}
				onOpen={openPanel}
				onDragStart={(event) => {
					dragFrom(event, null);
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
	readonly onOpen: () => void;
	readonly onDragStart: (event: PointerEvent<HTMLElement>) => void;
}

/**
 * The feed bubble over the trough: a tap feeds, or fills a larger trough once every animal has
 * eaten; a drag carries; short of feed a tap opens the panel.
 */
function FeedBubble({ index, cue, trough, isCarrying, ...on }: FeedBubbleProps) {
	if (cue.state === "none") return null;

	const id = currentContent.pens[index]?.id ?? "";
	const hasFeed = cue.state !== "short";
	return (
		// It takes presses: the lot's own box takes none, so its sprite never covers the lots behind
		// it (#1207). A press while there is feed may become a drag: the map doesn't pan under it.
		<div
			data-feed-bubble
			data-keeps-press={hasFeed ? "" : undefined}
			onPointerDownCapture={hasFeed ? on.onDragStart : undefined}
			className="absolute -translate-x-1/2 -translate-y-full"
			style={{ pointerEvents: "auto", left: trough.x, top: trough.y }}
		>
			<ThoughtBubble
				size="md"
				picture={<GoodPicture id={currentContent.pens[index]?.feed ?? ""} />}
				{...(cue.state !== "short"
					? {
							count: cue.inBarn,
							// The bell calls for a hungry animal, and rests while the feed is in hand (#1056).
							motion: isCarrying || cue.state === "fill" ? "rest" : "ring",
							press: {
								label: (cue.state === "fill" ? phraseFillCue : phraseFeedCue)(id, cue.inBarn),
								onPress: on.onFeed,
							},
						}
					: {
							isShort: true,
							press: { label: phraseFeedCue(id, null), onPress: on.onOpen },
						})}
			/>
		</div>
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
	readonly onOpen: () => void;
	readonly onDragStart: (event: PointerEvent<HTMLElement>, first: DragTarget) => void;
}

/**
 * One animal on its spot: a tap feeds it while the barn holds feed, and a drag starts from it;
 * short of feed, or on a fed animal, a tap opens the pen's panel. A clock leaf, since a fed one's
 * name says its time left.
 */
function HerdAnimal(props: HerdAnimalProps) {
	const { index, look, spot, stage, cue, landed, onFeed, onOpen, onDragStart } = props;
	const box = useRef<HTMLDivElement>(null);
	const label = useFarm((s) => labelAnimal(look, index, s.now));
	const place = stage.animals[spot] ?? stage.animals.at(-1);
	if (place === undefined) return null;

	const isThinking = look.isHungry && cue.state !== "none";
	const canFeed = isThinking && cue.state === "feed";
	const feed = () => {
		onFeed(box.current);
	};
	const drag = (event: PointerEvent<HTMLElement>) => {
		const at = readMiddle(box.current) ?? origin;
		onDragStart(event, { slot: look.slot, spot: String(spot), at });
	};
	return (
		<Walker
			ref={box}
			walk={place.route}
			size={place.size}
			data-slot={look.slot}
			data-spot={spot}
			// A press here may become a drag that feeds: the map doesn't pan under it.
			data-keeps-press={canFeed ? "" : undefined}
			onPointerDownCapture={canFeed ? drag : undefined}
		>
			<MapAnimal
				label={label}
				picture={<AnimalPicture spot={place} fallback={findAnimalSprite(index)} />}
				isHungry={look.isHungry}
				thought={
					isThinking && <Thought index={index} slot={look.slot} isShort={cue.state === "short"} />
				}
				motionKey={landed}
				onPress={canFeed ? feed : onOpen}
			/>
		</Walker>
	);
}

interface ThoughtProps {
	readonly index: number;
	readonly slot: number;
	readonly isShort: boolean;
}

/** A hungry animal's thought: its feed, faded when short. */
function Thought({ index, slot, isShort }: ThoughtProps) {
	return (
		<ThoughtBubble
			size="sm"
			picture={<GoodPicture id={currentContent.pens[index]?.feed ?? ""} size="xs" />}
			isShort={isShort}
			motion="bob"
			offset={slot}
		/>
	);
}

interface AnimalPictureProps {
	readonly spot: HerdSpot;
	/** The sprite drawn while the art is unset or its sheets fail. */
	readonly fallback: SpriteId;
}

/** An animal's sheets from the art (#1320), or its sprite without them. */
function AnimalPicture({ spot, fallback }: AnimalPictureProps) {
	const [hasFailed, setHasFailed] = useState(false);
	const files = findAnimalSheets(spot.kind);
	const [idle, eat, walk] = [files.idle, files.eat, files.walk].map(findArtUrl);
	if (!idle || !eat || !walk || hasFailed) {
		return <Sprite id={fallback} alt="" />;
	}

	return (
		<SheetSprite
			sheets={{ idle, eat, walk }}
			offset={spot.offset}
			onError={() => {
				setHasFailed(true);
			}}
		/>
	);
}

const origin: ScreenPoint = { x: 0, y: 0 };

/**
 * Runs `then` on the predicted farm as it is now, once it has loaded: for a press, which needs the
 * farm, without a subscription that draws the herd again on every tick.
 */
function useWithFarm(): (then: (farm: FarmState) => void) => void {
	const store = useProvidedFarm();
	return (then) => {
		const farm = store?.getState().predicted ?? null;
		if (farm !== null) then(farm);
	};
}

/** An element's middle on the screen; null without one. */
function readMiddle(element: Element | null): ScreenPoint | null {
	if (element === null) return null;

	const { left, top, width, height } = element.getBoundingClientRect();
	return { x: left + width / 2, y: top + height / 2 };
}
