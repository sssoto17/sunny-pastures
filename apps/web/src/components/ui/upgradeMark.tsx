import { ArrowUp, Check } from "lucide-react";
import { tv } from "tailwind-variants/lite";

export interface UpgradeMarkProps {
	/**
	 * `hot`: barn red, the store is full and its upgrade can be bought now; `quiet`: an upgrade is
	 * there; `faded`: it is locked or short of coins; `done`: a green tick, fully upgraded.
	 */
	readonly state: "hot" | "quiet" | "faded" | "done";
}

/**
 * The small ↑ on a store card's corner (#1265, decided in #1146): it says an upgrade is there and
 * is never a button of its own; the card's name says what it is in words, so colour is never the
 * only signal. Barn red only in the one moment the upgrade asks for attention. Pattern: a
 * presentational atom keyed on `state`; rejected: a raised ↑ button on each meter (#1146, C2).
 */
export function UpgradeMark({ state }: UpgradeMarkProps) {
	return (
		<span aria-hidden data-state={state} className={upgradeMark({ state })}>
			{state === "done" ? (
				<Check className="size-4" strokeWidth={2.5} />
			) : (
				<ArrowUp className="size-3" strokeWidth={3} />
			)}
		</span>
	);
}

const upgradeMark = tv({
	base: "grid size-5 place-items-center rounded-full border border-transparent forced-colors:border-[CanvasText]",
	variants: {
		state: {
			// Highlight in forced colours, as Badge's accent is, so hot still differs from quiet.
			hot: "bg-accent text-on-accent shadow-flat forced-colors:bg-[Highlight] forced-colors:text-[HighlightText] forced-colors:forced-color-adjust-none",
			quiet: "bg-card text-muted shadow-flat",
			faded: "bg-card text-muted opacity-50 shadow-flat",
			// On a phone the tick sits on the card's edge, so it keeps a linen disc there.
			done: "text-success max-sm:bg-card max-sm:shadow-flat",
		},
	},
});
