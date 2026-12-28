import { ArrowUp, Lock, Plus } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

import { Button } from "./button";
import { Meter } from "./meter";
import { Note } from "./note";
import { Price } from "./price";
import { focusRing } from "./shared";

/** What stands at the row's end. */
export type UpgradeOffer =
	/** The buy button; with a `reason` it is off, and the row says why. */
	| {
			readonly kind: "buy";
			readonly price: number;
			/** The button's accessible name: "Larger trough, 80 coins". */
			readonly label: string;
			/** `larger`: an up arrow; `more`: a plus. */
			readonly icon: "larger" | "more";
			readonly reason: string | null;
			/** Off while the farm can't send (reconnecting). */
			readonly isDisabled: boolean;
			readonly onBuy: () => void;
	  }
	/** A lock and what it waits for ("Level 12"), said in full by `label`. */
	| { readonly kind: "locked"; readonly words: string; readonly label: string }
	/** Nothing more to buy: a green tick and its words ("Largest"). */
	| { readonly kind: "done"; readonly words: string };

export interface UpgradeRowProps {
	/** 48 px, hidden from assistive tech. */
	readonly picture: ReactNode;
	readonly title: string;
	/** How full it is now, as a meter beside the title; left out, the title alone. */
	readonly fill?: { readonly value: number; readonly max: number; readonly words: string };
	/** What it is now and after the upgrade: "Holds 5 → 10 portions". */
	readonly step: string;
	/** What a screen reader hears in the step's place: "Holds 5 now, 10 after". */
	readonly stepLabel: string;
	/** What it does, in a few muted words; a `reason` takes its place. */
	readonly help: string;
	readonly offer: UpgradeOffer;
}

/**
 * One upgrade in a panel: what the piece is now, what the next step brings, and its price, together
 * (admin, 28 Dec 2026). Everything is printed, so no tooltip has to explain it: a finger has no
 * hover, and its tap on the button buys. Pattern: a presentational atom over Meter, Price and Note;
 * the rules are its owner's dry run (MUST-12). Rejected: two buttons side by side, each with an ⓘ on
 * its corner (#1527), which outshone the offer and hid what it brings.
 */
export function UpgradeRow({
	picture,
	title,
	fill,
	step,
	stepLabel,
	help,
	offer,
}: UpgradeRowProps) {
	const styles = upgradeRow();
	const row = useRef<HTMLDivElement>(null);
	const hasBought = useRef(false);
	const { kind } = offer;
	const reason = kind === "buy" ? offer.reason : null;
	// The last step takes its button away, which would drop a keyboard's place in the panel.
	useEffect(() => {
		if (hasBought.current && kind !== "buy") row.current?.focus({ preventScroll: true });
		hasBought.current = false;
	}, [kind]);
	return (
		<div ref={row} role="group" aria-label={title} tabIndex={-1} className={styles.root()}>
			<span aria-hidden className={styles.picture()}>
				{picture}
			</span>
			<div className={styles.words()}>
				{fill === undefined ? (
					<span className={styles.title()}>{title}</span>
				) : (
					<Meter label={title} value={fill.value} max={fill.max} valueLabel={fill.words} />
				)}
				<p className={styles.step()}>
					<span aria-hidden>{step}</span>
					<span className="sr-only">{stepLabel}</span>
				</p>
				<p className={reason === null ? styles.help() : styles.step()}>{reason ?? help}</p>
			</div>
			{offer.kind === "done" && <Note tone="done">{offer.words}</Note>}
			{offer.kind === "locked" && (
				<span className={styles.lock()}>
					<Lock aria-hidden size={15} />
					<span aria-hidden>{offer.words}</span>
					<span className="sr-only">{offer.label}</span>
				</span>
			)}
			{offer.kind === "buy" && (
				<Button
					aria-label={offer.label}
					isRefused={reason !== null}
					isDisabled={offer.isDisabled}
					onPress={() => {
						if (reason !== null) return;

						hasBought.current = true;
						offer.onBuy();
					}}
				>
					{offer.icon === "larger" ? (
						<ArrowUp aria-hidden size={18} />
					) : (
						<Plus aria-hidden size={18} />
					)}
					<Price value={offer.price} />
				</Button>
			)}
		</div>
	);
}

const upgradeRow = tv({
	slots: {
		root: `grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md ${focusRing}`,
		picture: "grid size-12 place-items-center *:size-full *:object-contain",
		words: "grid gap-1",
		title: "text-sm font-bold",
		step: "text-xs leading-snug font-bold text-ink tabular-nums",
		help: "text-xs leading-snug text-muted",
		lock: "inline-flex items-center gap-1 text-sm font-bold whitespace-nowrap text-muted",
	},
});
