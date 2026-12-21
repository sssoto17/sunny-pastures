import type { CSSProperties } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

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
 * token's pill holding a gold handbell, tilted 20° left, that rings every 4 s, the first 1 s after
 * it shows, for every player (as the pen's feed, #1056; BASE-03), and a pop that takes it away as
 * the goods token's does. Its middle is its anchor, so it grows back from there at every zoom.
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
					<span aria-hidden className={styles.tilt()}>
						<Handbell className={styles.bell()} />
					</span>
				</span>
			</AriaButton>
		</span>
	);
}

/**
 * The handbell, a 24 px-grid icon in lucide's style, which has none (#1231): a knob and handle, a
 * flared bell in the scene's gold and a clapper under its rim.
 */
function Handbell({ className }: { readonly className: string }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
		>
			<path d="M12 17v1.5" />
			<circle cx="12" cy="20.5" r="1.5" />
			<path
				className="fill-scene-gold"
				d="M5.5 17c1.4-1.6 2.3-3.8 2.3-6.7a4.2 4.2 0 0 1 8.4 0c0 2.9.9 5.1 2.3 6.7Z"
			/>
			<path d="M12 6.1V4.6" />
			<circle cx="12" cy="3" r="1.6" />
		</svg>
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
		tilt: "block -rotate-20",
		// A good's picture size (28 px), swung from its knob: the pen feed's `feed-ring` (globals.css).
		bell: "block size-7 origin-[50%_8%] overflow-visible animate-[feed-ring_4s_var(--ease-in-out)_1s_infinite]",
	},
	variants: {
		motion: {
			ring: {},
			pop: { pill: "animate-[token-pop_220ms_var(--ease-out)_forwards]" },
		},
	},
});
