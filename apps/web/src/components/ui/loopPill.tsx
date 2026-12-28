import { ChevronUp, Repeat } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing, raised } from "./shared";

/** One input of the looped recipe: its picture and how many the farm has of how many a job takes. */
interface LoopNeed {
	readonly id: string;
	/** "Wheat: 2 of 3", for assistive tech. */
	readonly label: string;
	/** A `GoodPicture` at `xs`. */
	readonly picture: ReactNode;
	readonly have: number;
	readonly amount: number;
}

export interface LoopPillProps {
	/** "Bread, looped", or ", stopped" when it can't run, for assistive tech. */
	readonly label: string;
	/** The looped recipe's good: a `GoodPicture` at `xs`. */
	readonly picture: ReactNode;
	readonly needs: readonly LoopNeed[];
	/** Greyed: it can't run (#1055). */
	readonly isStopped: boolean;
	/** The phone panel's "Change" chip, which opens the recipes to pick another; none in the hover. */
	readonly onChange?: () => void;
}

/**
 * The Loop's card, in the queue's place while the Loop is on (#1144, admin 14 Dec 2026, decided in
 * #1055): an oatmeal pill with the looped recipe's picture in a linen disc carrying the loop mark,
 * then each input as its picture and "have / need", a short have in the danger red and bold. It
 * greys when the recipe can't run. The words are in its name and each need's, never in the colour
 * alone (DESIGN.md, Never Colour Alone). With its "Change" chip, in the phone's panel, it is a
 * control, so it stands raised on the card's raised style with its disc and chip in oatmeal (#1173,
 * #1144's "raised looped-recipe pill"); the hover's stays flat. Pattern: a presentational atom; the
 * counts are its owner's.
 */
export function LoopPill({ label, picture, needs, isStopped, onChange }: LoopPillProps) {
	const styles = loopPill({ isStopped, isRaised: onChange !== undefined });
	return (
		<div role="group" aria-label={label} className={styles.root()}>
			<span className={styles.disc()}>
				{picture}
				<span aria-hidden className={styles.mark()}>
					<Repeat size={13} />
				</span>
			</span>
			<ul className={styles.needs()}>
				{needs.map((need) => (
					<li key={need.id} aria-label={need.label} className={styles.need()}>
						{need.picture}
						<b className={need.have < need.amount ? "text-danger" : ""}>{need.have}</b>
						<span className="text-muted">/ {need.amount}</span>
					</li>
				))}
			</ul>
			{onChange !== undefined && (
				<AriaButton
					aria-label="Change the looped recipe"
					onPress={onChange}
					className={styles.change()}
				>
					Change
					<ChevronUp aria-hidden size={14} />
				</AriaButton>
			)}
		</div>
	);
}

/** The pill's styles, which `SupplyPill` shares. */
export const loopPill = tv({
	slots: {
		root: "inline-flex items-center gap-3 rounded-full py-1.5 pr-3.5 pl-1.5 transition-[opacity,filter] duration-(--duration-base) ease-out",
		disc: "relative grid size-12 place-items-center rounded-full",
		mark: "absolute -top-1 -right-1 grid size-5.5 place-items-center rounded-full bg-accent text-on-accent shadow-flat",
		// 32 px to the eye, with a 44 px target on a phone (#1144).
		change: `relative ml-auto inline-flex h-8 cursor-pointer after:absolute after:-inset-y-1.5 after:inset-x-0 items-center gap-0.5 rounded-full border border-transparent bg-inset px-3 text-sm font-bold shadow-raised transition-[scale] duration-(--duration-fast) ease-out data-pressed:scale-97 forced-colors:border-[ButtonText] ${focusRing}`,
		// Whole needs wrap to a second row, never a count inside one (#1292, admin 21 Dec 2026).
		needs: "flex flex-wrap gap-3",
		need: "inline-flex shrink-0 items-center gap-0.5 text-sm font-bold whitespace-nowrap tabular-nums [&_img]:size-6",
	},
	variants: {
		isRaised: {
			true: { root: `${raised} shadow-raised`, disc: "bg-inset" },
			false: {
				root: "border border-transparent bg-inset forced-colors:border-[CanvasText]",
				disc: "bg-card",
			},
		},
		isStopped: {
			true: {
				disc: "*:first:opacity-55 *:first:grayscale",
				need: "[&_img]:opacity-55 [&_img]:grayscale",
			},
			false: {},
		},
	},
});
