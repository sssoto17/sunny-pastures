import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface MapAnimalProps {
	/** What a press does to it, for assistive tech: its picture says nothing. */
	readonly label: string;
	/** Its sprite, filling the button. */
	readonly picture: ReactNode;
	/** With its thought over its head, the one sign of its hunger: its picture keeps its colours. */
	readonly isHungry: boolean;
	/** A ThoughtBubble over its head while it is hungry. */
	readonly thought?: ReactNode;
	/** Change it to squash it once, as the feed lands. @default 0 */
	readonly motionKey?: number;
	readonly onPress?: () => void;
}

/**
 * An animal standing in its pen on the map (#1263, decided in #1056): its picture, a SheetSprite
 * on its ground shadow (#1320), with its thought over its head while hungry. As its feed lands it
 * squashes and stretches about its feet (320 ms), the map's motion, so for every player (DESIGN.md,
 * The Still Stall Rule). Its owner places and sizes it; its hit area is at least 44 px on screen at every
 * zoom, and a tap on its thought presses it too. Pattern: a presentational atom
 * over React Aria's Button; the motion plays on an inner box, so a replay never remounts the
 * focused button.
 */
export function MapAnimal({
	label,
	picture,
	isHungry,
	thought = null,
	motionKey = 0,
	onPress,
}: MapAnimalProps) {
	const styles = mapAnimal({ isHungry, hasLanded: motionKey > 0 });
	return (
		<AriaButton
			aria-label={label}
			data-hungry={isHungry}
			className={styles.root()}
			{...(onPress === undefined ? {} : { onPress })}
		>
			<span key={motionKey} data-animal-picture="" className={styles.picture()}>
				{picture}
			</span>
			{thought !== null && <span className={styles.thought()}>{thought}</span>}
		</AriaButton>
	);
}

const mapAnimal = tv({
	slots: {
		// At least 44 px on screen at every zoom (WCAG 2.5.8, #1263): a hit area round its middle.
		root: [
			"relative block size-full cursor-pointer touch-none rounded-md select-none",
			"before:absolute before:top-1/2 before:left-1/2 before:size-[max(100%,calc(44px/var(--map-zoom,1)))] before:-translate-1/2",
			focusRing,
		].join(" "),
		// Its shadow is its picture's own: a SheetSprite stands on its ground shadow (#1320).
		picture: "block size-full origin-bottom *:size-full *:object-contain",
		// Inside the button, so a tap on the thought is a press on the animal (#1263).
		thought: "absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2",
	},
	variants: {
		isHungry: {
			true: { root: "cursor-grab" },
			false: {},
		},
		// Not on its first draw: only a feed that lands squashes it.
		hasLanded: { true: { picture: "animate-[animal-squash_320ms_ease-out]" }, false: {} },
	},
});
