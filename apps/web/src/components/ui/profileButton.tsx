import type { ReactNode, Ref } from "react";
import { Button as AriaButton, type ButtonProps } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";

export interface ProfileButtonProps extends Pick<ButtonProps, "onPress" | "onHoverChange"> {
	/** The meter button's name for assistive tech: who it is and how far along, in words. */
	label: string;
	/** On the round avatar: a name's first letter. */
	initial: string;
	/** On the avatar's lower right edge, in a green badge: a rank, such as a Level. */
	badge: string;
	/** The display name; a long one is cut with "…". */
	title: string;
	/** The value, short, beside the name ("18 / 30 XP"); never cut. */
	value: string;
	/**
	 * The value's unit apart from it, with its picture, 20 px at most, right before the value. On a
	 * phone the picture stands in for the word, or a name would have no room left.
	 */
	unit?: { readonly word: string; readonly picture: ReactNode };
	/** How full the bar under the name is, from 0 to 1. */
	progress: number;
	/** The avatar's own button, for what the avatar opens (#1249); without it, the avatar is drawn only. */
	avatar?: { readonly label: string; readonly onPress: () => void };
	/** The piece's element, avatar and meter, for a card that stands under it. */
	ref?: Ref<HTMLDivElement>;
	/** The bar's track, for a card lined up with the bar (#1245). */
	meterRef?: Ref<HTMLSpanElement>;
}

/**
 * The player's own piece (#1132's Resolution, "player panel 2"; #1177): a 60 px round avatar,
 * ringed in linen, standing over the left end of a 52 px linen panel, with a rank badge on the
 * avatar's lower right edge, and the name and a short value on one line over a 10 px bar. The
 * panel, the meter, is a button (`onPress`, `onHoverChange`); given `avatar`, the avatar is a second
 * one beside it, 60 px round (#1249). What is drawn is hidden from assistive tech, which hears each
 * button's label. Its width is its parent's. Pattern: a presentational atom, as the Tally beside it;
 * rejected: a `Meter` variant, since this one presses, and a meter inside a button is read twice;
 * and one button over both, which can't open two things.
 */
export function ProfileButton({
	label,
	initial,
	badge,
	title,
	value,
	unit,
	progress,
	avatar,
	ref,
	meterRef,
	...rest
}: ProfileButtonProps) {
	const styles = profileButton();
	const percent = Math.round(Math.min(1, Math.max(0, progress)) * 1000) / 10;
	const face = (
		<>
			<span aria-hidden className={styles.face()}>
				{initial}
			</span>
			<span aria-hidden className={styles.badge()}>
				{badge}
			</span>
		</>
	);
	return (
		<div ref={ref} data-player-panel="" className={styles.root()}>
			{avatar === undefined ? (
				<span className={styles.who()}>{face}</span>
			) : (
				<AriaButton
					aria-label={avatar.label}
					onPress={avatar.onPress}
					className={`${styles.who()} ${styles.press()}`}
				>
					{face}
				</AriaButton>
			)}
			<AriaButton {...rest} aria-label={label} className={`${styles.plate()} ${styles.press()}`}>
				<span aria-hidden className={styles.line()}>
					<span className={styles.title()}>{title}</span>
					<span className={styles.value()}>
						{unit?.picture}
						{value}
						{unit !== undefined && <span className={styles.unit()}> {unit.word}</span>}
					</span>
				</span>
				<span aria-hidden ref={meterRef} className={styles.track()}>
					<span className={styles.fill()} style={{ width: `${String(percent)}%` }} />
				</span>
			</AriaButton>
		</div>
	);
}

const profileButton = tv({
	slots: {
		root: "relative flex h-15 w-full min-w-0 items-center text-left text-ink select-none",
		// Each button: 60 px round and 52 px tall, both over the 44 px target (#1249).
		press: `cursor-pointer ease-out data-pressed:scale-98 ${focusRing}`,
		who: "relative z-10 shrink-0 rounded-full transition-[scale] duration-(--duration-instant)",
		face: "grid size-15 place-items-center rounded-full border-3 border-card bg-scene-wheat font-display text-xl leading-none font-semibold shadow-raised forced-colors:border-[CanvasText]",
		badge:
			"absolute -right-[5px] -bottom-[3px] grid h-[26px] min-w-[26px] place-items-center rounded-full border-2 border-card bg-success px-[5px] font-display text-sm leading-none font-semibold text-on-accent tabular-nums forced-colors:border-[CanvasText]",
		plate:
			"-ml-[34px] grid h-13 min-w-0 flex-1 content-center gap-[5px] rounded-lg border border-transparent bg-card pr-2.5 pl-[46px] shadow-raised transition-[scale,box-shadow] duration-(--duration-base) data-hovered:shadow-float forced-colors:border-[CanvasText]",
		line: "flex min-w-0 items-baseline justify-between gap-2 text-xs leading-tight whitespace-nowrap",
		title: "min-w-0 truncate font-display text-base leading-tight font-semibold",
		value: "shrink-0 font-bold tabular-nums",
		unit: "phone:hidden",
		track:
			"block h-2.5 overflow-hidden rounded-full border border-transparent bg-inset forced-colors:border-[CanvasText]",
		// The fill is the bar's information, so in forced colours it keeps Highlight (#842).
		fill: "block h-full rounded-full bg-success transition-[width] duration-(--duration-slow) ease-out forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none",
	},
});
