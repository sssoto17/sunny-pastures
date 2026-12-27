import type { CSSProperties } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { Sprite } from "@/client/sprites";

import { focusRing, tokenPill, tokenZoom } from "./shared";

export interface BellTokenProps {
	/** What a press opens and why, in words ("Orders: 2 orders ready to deliver"). */
	readonly label: string;
	/** `ring` rings the bell for as long as it stands; `pop` takes the token away. @default "ring" */
	readonly motion?: "ring" | "pop";
	readonly onPress?: () => void;
	readonly isDisabled?: boolean;
}

/**
 * A ringing handbell on the map, saying something waits there (#1275, decided in #1231): the goods
 * token's pill holding the bell's sprite (#1353), mirrored so the picture's own tilt leans the other
 * way (#1364), that rings every 4 s, the first 1 s after it shows, for every player (as
 * the pen's feed, #1056; BASE-03), and a pop that takes it away as the goods token's does. Its
 * middle is its anchor, so it grows back from there at every zoom.
 * Pattern: a presentational atom over React Aria's Button, sharing the goods token's shell.
 * Rejected: `GoodsToken` with a bell picture, whose pictures wave every 6 s and which grows from
 * its bottom edge, and a count on the bell, which the Orders tile's badge carries.
 */
export function BellToken({ label, motion = "ring", onPress, isDisabled = false }: BellTokenProps) {
	const styles = bellToken({ motion });
	return (
		<span style={zoomStyle}>
			<AriaButton
				aria-label={label}
				data-motion={motion}
				className={styles.root()}
				isDisabled={isDisabled}
				{...(onPress === undefined ? {} : { onPress })}
			>
				<span data-pill="" className={styles.pill()}>
					<Sprite id="bell" alt="" draggable={false} className={styles.bell()} />
				</span>
			</AriaButton>
		</span>
	);
}

const zoomStyle: CSSProperties = {
	display: "inline-block",
	scale: tokenZoom,
	transformOrigin: "center",
};

const bellToken = tv({
	slots: {
		root: `inline-flex min-h-11 min-w-11 cursor-pointer rounded-full select-none ${focusRing}`,
		pill: tokenPill,
		// A good's picture size (28 px), swung from its top: the pen feed's `feed-ring` (globals.css).
		// `scale` applies inside the ring's `rotate`, so the mirror turns the picture and not the ring.
		bell: "block size-7 -scale-x-100 origin-[50%_8%] object-contain animate-[feed-ring_4s_var(--ease-in-out)_1s_infinite]",
	},
	variants: {
		motion: {
			ring: {},
			pop: { pill: "animate-[token-pop_220ms_var(--ease-out)_forwards]" },
		},
	},
});
