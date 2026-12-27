import { Clock, Lock, Repeat } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing } from "./shared";
import { Tooltip } from "./tooltip";

/** One input of a recipe: its picture and how many the farm has of how many a job takes. */
interface RecipeNeed {
	readonly id: string;
	/** "Wheat: have 10, need 2", for assistive tech. */
	readonly label: string;
	/** A `GoodPicture` at `xs`. */
	readonly picture: ReactNode;
	readonly have: number;
	readonly amount: number;
}

export interface RecipeTileProps {
	/** The button's name: "Start bread". */
	readonly label: string;
	/** What it makes: "Bread". */
	readonly name: string;
	/** The job's time: "5 min". */
	readonly time: string;
	/** The good it makes: a `GoodPicture` at `md`. */
	readonly picture: ReactNode;
	readonly needs: readonly RecipeNeed[];
	/** `open` starts; `locked` shows a lock; `short` can't start now. Either of the last two says why. */
	readonly state: "open" | "locked" | "short";
	/** What a locked one waits for, after the lock in its needs' place: "Tier 2", "Level 5". */
	readonly lock?: string | null;
	/** Why it doesn't start, in a few words: shown in a tooltip on hover, focus or a press. */
	readonly reason: string | null;
	/** The Loop loops it: the loop mark on its corner. @default false */
	readonly isLooped?: boolean;
	/** Off while the farm can't send (reconnecting). @default false */
	readonly isDisabled?: boolean;
	/**
	 * A press on an open or a short card: its owner starts it, or says why not beside the building.
	 * Returns whether it started; a refused press shakes the card (#1144).
	 */
	readonly onStart: () => boolean;
}

/**
 * A recipe in a facility's panel (#1144, admin 14 Dec 2026, decided in #1055; the prototype's card,
 * admin 14 Dec 2026): an oatmeal card, as tall as its row, with the job's time and a clock in its
 * top left, the good, its name on up to two lines, and the inputs as "have/need" inside the card. A
 * locked card fades and reads "Tier 2" or "Level 5" after a lock in the inputs' place; a card that
 * can't start greys its picture. Both say why in a tooltip on hover or focus, and stay focusable
 * (`aria-disabled`). A press on a locked one opens the tooltip; a press on a short one is its
 * owner's to refuse, beside the building, and the card shakes (#1055). The inputs also follow as a list for assistive tech,
 * since a button holds no list. Pattern: a presentational atom over React Aria's Button and the
 * Tooltip atom; the rules are its owner's dry run (MUST-12).
 */
export function RecipeTile({
	label,
	name,
	time,
	picture,
	needs,
	state,
	lock = null,
	reason,
	isLooped = false,
	isDisabled = false,
	onStart,
}: RecipeTileProps) {
	const [isTipOpen, setIsTipOpen] = useState(false);
	const [isShaking, setIsShaking] = useState(false);
	const styles = recipeTile({ state, isShaking });
	const button = (
		<AriaButton
			aria-label={label}
			aria-disabled={state !== "open"}
			isDisabled={isDisabled}
			onPress={() => {
				if (state === "locked") setIsTipOpen(true);
				else if (!onStart()) setIsShaking(true);
			}}
			onAnimationEnd={() => {
				setIsShaking(false);
			}}
			className={styles.tile()}
		>
			<span className={styles.time()}>
				<Clock aria-hidden size={11} strokeWidth={2.5} />
				{time}
			</span>
			{isLooped && (
				<span aria-hidden className={styles.mark()}>
					<Repeat size={13} />
				</span>
			)}
			<span className={styles.picture()}>{picture}</span>
			<span className={styles.name()}>{name}</span>
			<span aria-hidden className={styles.needs()}>
				{state === "locked" ? (
					<span className={styles.lock()}>
						<Lock size={12} strokeWidth={2.5} />
						{lock}
					</span>
				) : (
					needs.map((need) => (
						<span key={need.id} className={styles.need()}>
							{need.picture}
							<b className={need.have < need.amount ? "text-danger" : ""}>{need.have}</b>
							<span className="text-muted">/{need.amount}</span>
						</span>
					))
				)}
			</span>
		</AriaButton>
	);
	return (
		<div className="grid h-full">
			{reason === null ? (
				button
			) : (
				<Tooltip trigger={button} isOpen={isTipOpen} onOpenChange={setIsTipOpen}>
					{reason}
				</Tooltip>
			)}
			{state !== "locked" && (
				<ul aria-label={`${name} needs`} className="sr-only">
					{needs.map((need) => (
						<li key={need.id}>{need.label}</li>
					))}
				</ul>
			)}
		</div>
	);
}

const recipeTile = tv({
	slots: {
		tile: [
			"relative grid h-full w-full grid-rows-[3.25rem_2.4em_auto] content-start justify-items-center gap-y-1.5 rounded-lg border-2 border-transparent bg-inset px-1.5 pt-3.5 pb-2.5 select-none",
			"transition-[scale,opacity,filter] duration-(--duration-base) ease-out data-hovered:scale-104 data-pressed:scale-97 data-pressed:duration-(--duration-instant)",
			"data-disabled:cursor-default forced-colors:border-[ButtonText]",
			focusRing,
		].join(" "),
		time: "absolute top-1.5 left-2 inline-flex items-center gap-0.5 text-xs leading-none font-bold text-muted tabular-nums",
		mark: "absolute -top-1.5 -right-1.5 grid size-5.5 place-items-center rounded-full bg-accent text-on-accent shadow-flat",
		picture: "grid size-11 place-items-center self-end *:max-h-full *:max-w-full",
		name: "line-clamp-2 self-center text-center font-display text-sm leading-tight font-semibold",
		needs: "flex flex-wrap justify-center gap-x-2 gap-y-1",
		need: "inline-flex items-center gap-0.5 text-xs font-bold tabular-nums [&_img]:size-5",
		lock: "inline-flex items-center gap-1 text-xs font-extrabold text-muted",
	},
	variants: {
		state: {
			open: { tile: "cursor-pointer" },
			locked: { tile: "cursor-help opacity-50" },
			short: { tile: "cursor-pointer", picture: "opacity-55 grayscale" },
		},
		isShaking: {
			true: { tile: "animate-[token-shake_var(--duration-slow)_var(--ease-in-out)]" },
			false: {},
		},
	},
});
