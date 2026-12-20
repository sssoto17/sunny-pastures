import { useMemo, type ReactNode } from "react";

import { currentContent } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import { useFarmPlay } from "@/client/store/context";
import { GoodPicture, MapAnimal, ThoughtBubble } from "@/components/ui";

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
}

/**
 * The pen's animals on the map and the feed bubble over its trough (#1263, decided in #1056). A
 * hungry animal is pale and thinks of its feed, and the bubble counts the barn's feed and
 * rings. Short of feed, the thoughts and the bubble show the feed mill. Pattern: a container over the store; the
 * looks are the `MapAnimal` and `ThoughtBubble` atoms, placed by the map's stage.
 */
export function Herd({ index, stage }: HerdProps) {
	const { farm, now } = useFarmPlay();
	const pen = farm?.pens[index] ?? null;
	const cue = useMemo<FeedCue>(
		() => (farm === null ? noCue : findFeedCue(farm, index)),
		[farm, index],
	);
	const animals = useMemo(
		() => (pen === null ? [] : listAnimals(pen, index, cue, now)),
		[pen, index, cue, now],
	);
	if (farm === null) return null;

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

/** One animal on its spot. */
function HerdAnimal({ index, look, spot, stage, cue }: HerdAnimalProps) {
	const place = stage.animals[spot] ?? stage.animals.at(-1);
	if (place === undefined) return null;

	const size = stage.animalSize;
	const isThinking = look.isHungry && cue.state !== "none";
	return (
		<Placed at={{ x: place.x - size / 2, y: place.y - size }} size={size} spot={spot}>
			<MapAnimal
				label={look.label}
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

const noCue: FeedCue = { state: "none" };
