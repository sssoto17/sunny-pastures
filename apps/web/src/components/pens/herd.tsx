import { useMemo, type ReactNode } from "react";

import { currentContent } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import { selectPen } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { GoodPicture, MapAnimal, ThoughtBubble } from "@/components/ui";

import {
	findAnimalSprite,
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

/** Where the map stands the pen's animals and its feed bubble (the map's `PenStage`, #1263). */
export interface HerdStage {
	readonly animals: readonly StagePoint[];
	readonly animalSize: number;
	readonly trough: StagePoint;
}

export interface HerdProps {
	readonly index: number;
	readonly stage: HerdStage;
}

/**
 * The pen's animals on the map and the feed bubble over its trough (#1263, decided in #1056). A
 * hungry animal is pale and thinks of its feed, and the bubble counts the barn's feed and
 * rings. Short of feed, the thoughts and the bubble show the feed mill. Pattern: a container over the store; the
 * looks are the `MapAnimal` and `ThoughtBubble` atoms, placed by the map's stage.
 */
export function Herd({ index, stage }: HerdProps) {
	// Its pen's slice and its cue, memoised, never the clock: a tick that changes neither draws
	// nothing again, and each fed animal's time left is its own clock leaf.
	const pen = useFarm(useMemo(() => selectPen(index), [index]));
	const findCue = useMemo(() => selectFeedCue(index), [index]);
	const cue = useFarm((s) => findCue(s.predicted));
	const animals = useMemo(
		() => (pen === null ? [] : listAnimals(pen, index, cue)),
		[pen, index, cue],
	);
	if (pen === null) return null;

	const rule = currentContent.pens[index];
	return (
		<div className="pointer-events-none absolute inset-0">
			{animals.map((look) => (
				<HerdAnimal
					key={look.slot}
					index={index}
					look={look}
					spot={look.slot}
					stage={stage}
					cue={cue}
				/>
			))}
			{cue.state !== "none" && (
				<Placed at={stage.trough} className="-translate-x-1/2 -translate-y-full" isFeedBubble>
					<ThoughtBubble
						size="md"
						picture={<GoodPicture id={rule?.feed ?? ""} />}
						{...(cue.state === "feed"
							? { count: cue.inBarn, motion: "ring" }
							: { source: <Sprite id="feedMill" alt="" /> })}
					/>
				</Placed>
			)}
		</div>
	);
}

interface HerdAnimalProps {
	readonly index: number;
	readonly look: AnimalLook;
	readonly spot: number;
	readonly stage: HerdStage;
	readonly cue: FeedCue;
}

/** One animal on its spot: a clock leaf, since a fed one's name says its time left. */
function HerdAnimal({ index, look, spot, stage, cue }: HerdAnimalProps) {
	const label = useFarm((s) => labelAnimal(look, index, s.now));
	const place = stage.animals[spot] ?? stage.animals.at(-1);
	if (place === undefined) return null;

	const size = stage.animalSize;
	const isThinking = look.isHungry && cue.state !== "none";
	return (
		<Placed at={{ x: place.x - size / 2, y: place.y - size }} size={size} spot={spot}>
			<MapAnimal
				label={label}
				picture={<Sprite id={findAnimalSprite(index)} alt="" />}
				isHungry={look.isHungry}
				thought={
					isThinking && <Thought index={index} slot={look.slot} isShort={cue.state === "short"} />
				}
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
	readonly spot?: number;
	readonly isFeedBubble?: boolean;
	readonly className?: string;
	readonly children: ReactNode;
}

/**
 * A box at a point of the pen's stage, which takes presses: the lot's own box takes none, so its
 * sprite never covers the lots behind it (#1207).
 */
function Placed({ at, size, spot, isFeedBubble, className, children }: PlacedProps) {
	return (
		<div
			data-spot={spot}
			data-feed-bubble={isFeedBubble}
			className={`absolute ${className ?? ""}`}
			style={{ pointerEvents: "auto", left: at.x, top: at.y, width: size, height: size }}
		>
			{children}
		</div>
	);
}
