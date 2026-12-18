import type { Ref } from "react";
import { Button as AriaButton, type ButtonProps } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface ProfileButtonProps extends Pick<ButtonProps, "onPress" | "onHoverChange"> {
	/** The button's name for assistive tech: who it is and how far along, in words. */
	label: string;
	/** On the round avatar: a name's first letter. */
	initial: string;
	/** On the avatar's lower right edge, in a green badge: a rank, such as a Level. */
	badge: string;
	/** The display name; a long one is cut with "…". */
	title: string;
	/** The value, short, beside the name ("18 / 30 XP"); never cut. */
	value: string;
	/** How full the bar under the name is, from 0 to 1. */
	progress: number;
	/** The button's element, for a card that stands under it. */
	ref?: Ref<HTMLButtonElement>;
	/** The bar's track, for a card lined up with the bar (#1245). */
	meterRef?: Ref<HTMLSpanElement>;
}

/**
 * The player's own piece (#1132's Resolution, "player panel 2"; #1177): a 60 px round avatar,
 * ringed in linen, standing over the left end of a 52 px linen panel, with a rank badge on the
 * avatar's lower right edge, and the name and a short value on one line over a 10 px bar. The whole
 * piece is one button; what is drawn is hidden from assistive tech, which hears `label`. Its width
 * is its parent's. Pattern: a presentational atom, as the Tally beside it; rejected: a `Meter`
 * variant, since this one presses, and a meter inside a button is read twice.
 */
export function ProfileButton({
	label,
	initial,
	badge,
	title,
	value,
	progress,
	meterRef,
	...rest
}: ProfileButtonProps) {
	const styles = profileButton();
	const percent = Math.round(Math.min(1, Math.max(0, progress)) * 1000) / 10;
	return (
		<AriaButton {...rest} aria-label={label} data-player-panel="" className={styles.root()}>
			<span aria-hidden className={styles.who()}>
				<span className={styles.face()}>{initial}</span>
				<span className={styles.badge()}>{badge}</span>
			</span>
			<span aria-hidden className={styles.plate()}>
				<span className={styles.line()}>
					<span className={styles.title()}>{title}</span>
					<span className={styles.value()}>{value}</span>
				</span>
				<span ref={meterRef} className={styles.track()}>
					<span className={styles.fill()} style={{ width: `${String(percent)}%` }} />
				</span>
			</span>
		</AriaButton>
	);
}

const profileButton = tv({
	slots: {
		root: `group relative flex h-15 w-full min-w-0 cursor-pointer items-center rounded-lg text-left text-ink transition-[scale] duration-(--duration-instant) ease-out select-none data-pressed:scale-98 ${focusRing}`,
		who: "relative z-10 shrink-0",
		face: "grid size-15 place-items-center rounded-full border-3 border-card bg-scene-wheat font-display text-xl leading-none font-semibold shadow-raised forced-colors:border-[CanvasText]",
		badge:
			"absolute -right-[5px] -bottom-[3px] grid h-[26px] min-w-[26px] place-items-center rounded-full border-2 border-card bg-success px-[5px] font-display text-sm leading-none font-semibold text-on-accent tabular-nums forced-colors:border-[CanvasText]",
		plate:
			"-ml-[34px] grid h-13 min-w-0 flex-1 content-center gap-[5px] rounded-lg border border-transparent bg-card pr-2.5 pl-[46px] shadow-raised transition-shadow duration-(--duration-base) ease-out group-data-hovered:shadow-float forced-colors:border-[CanvasText]",
		line: "flex min-w-0 items-baseline justify-between gap-2 text-xs leading-tight whitespace-nowrap",
		title: "min-w-0 truncate font-display text-base leading-tight font-semibold",
		value: "shrink-0 font-bold tabular-nums",
		track:
			"block h-2.5 overflow-hidden rounded-full border border-transparent bg-inset forced-colors:border-[CanvasText]",
		// The fill is the bar's information, so in forced colours it keeps Highlight (#842).
		fill: "block h-full rounded-full bg-success transition-[width] duration-(--duration-slow) ease-out forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none",
	},
});
