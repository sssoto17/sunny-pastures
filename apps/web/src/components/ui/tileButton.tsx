import type { ReactNode, Ref } from "react";
import { Button as AriaButton, type PressEvent } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { Badge } from "./badge";
import { focusRing } from "./shared";

export interface TileButtonProps {
	/** The button's name, for assistive tech: the tile shows only its picture. */
	label: string;
	/** The picture on the tile: a sprite or an icon, hidden from assistive tech. */
	icon: ReactNode;
	/** A count waiting on the player, as an attention badge, and the words it stands for. */
	attention?: { count: number; words: string } | null;
	onPress?: (event: PressEvent) => void;
	/** Bumps the tile once each time it goes up: goods landing on Storage (#1054). @default 0 */
	bump?: number;
	/** The button's element, for a caller that needs its place on the screen. */
	ref?: Ref<HTMLButtonElement>;
}

/**
 * A HUD button (#911): a picture on a linen tile. With `attention` the badge shows the count, and
 * the name reads it in words ("Orders 2 to deliver").
 */
export function TileButton({ label, icon, attention = null, bump = 0, ...rest }: TileButtonProps) {
	const name =
		attention === null ? label : `${label} ${String(attention.count)} ${attention.words}`;
	const styles = tileButton({ isBumping: bump > 0 });
	return (
		<AriaButton {...rest} aria-label={name} className={styles.root()}>
			{/* A new key remounts the tile, which plays the bump again. */}
			<span key={bump} aria-hidden className={styles.tile()}>
				{icon}
			</span>
			{attention !== null && (
				<span aria-hidden className={styles.badge()}>
					<Badge tone="attention">{attention.count}</Badge>
				</span>
			)}
		</AriaButton>
	);
}

/**
 * A picture on a 56 px linen tile, named for assistive tech only, with an optional badge on the top
 * corner. Hover grows it a little, over the calm base duration, and pressing settles it back
 * (admin, 5 Dec). The scale runs under reduced motion too: it is small, follows the pointer and
 * never loops, which is what the Still Stall Rule guards against.
 */
const tileButton = tv({
	slots: {
		root: `group relative grid size-14 shrink-0 cursor-pointer place-items-center rounded-xl select-none ${focusRing}`,
		tile: "grid size-14 place-items-center rounded-xl border border-transparent bg-card shadow-raised transition-[scale,box-shadow] duration-(--duration-base) ease-out group-data-hovered:scale-108 group-data-hovered:shadow-float group-data-pressed:scale-97 group-data-pressed:duration-(--duration-instant) forced-colors:border-[ButtonText]",
		badge: "absolute -top-1.5 -right-1.5",
	},
	// The prototype's Storage bump (#1164): 1.1 and back in 240 ms, its own easing in `tile-bump`.
	variants: {
		isBumping: { true: { tile: "animate-[tile-bump_var(--duration-base)_linear]" }, false: {} },
	},
});
