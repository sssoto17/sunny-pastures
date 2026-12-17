import { Hourglass } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { tv } from "tailwind-variants/lite";

import { Sprite } from "@/client/sprites";

import { Coin } from "./coin";

/** What the slip holds: an order, the wait for the next one, or the discard question. */
export type OrderSlipProps = {
	/** The slip itself, which the board focuses once the button that held focus is gone. */
	readonly ref?: Ref<HTMLDivElement>;
} & (
	| {
			/** `ready` is a raised linen slip; `short` sinks flat into the board's well. */
			readonly tone: "ready" | "short";
			/** The slip's name: "Order 2, ready to deliver". */
			readonly label: string;
			/** The goods, side by side: `GoodCount`s. */
			readonly goods: ReactNode;
			/** What the order pays, and the words a screen reader hears for it. */
			readonly pay: { readonly coins: number; readonly xp: number; readonly words: string };
			/** The foot: the bin's `IconButton` beside a wide `Button`. */
			readonly foot: ReactNode;
	  }
	| {
			readonly tone: "waiting";
			readonly label: string;
			/** "New order in 48 s". */
			readonly words: ReactNode;
	  }
	| {
			readonly tone: "asking";
			readonly label: string;
			/** "Discard order?" */
			readonly title: string;
			/** "New one in 4 min." */
			readonly words: string;
			/** The answers, stacked where the foot was: Discard on top, Keep it below. */
			readonly actions: ReactNode;
	  }
);

/**
 * One slot of the order board (#1147's Resolution): every slip is the same height, with room for
 * three goods, whatever it holds. A ready order is a raised linen slip on the board's oatmeal well,
 * a short one is flat between linen and oatmeal with an edge line, a waiting slot is a dashed
 * outline, and the discard question has a brick edge. Pattern: one frame with a closed set of tones,
 * as the board's slots are one thing in four states; rejected: a component per state, which would
 * let their heights drift apart.
 */
export function OrderSlip(props: OrderSlipProps) {
	const styles = orderSlip({ tone: props.tone });
	return (
		<div
			ref={props.ref}
			role="group"
			aria-label={props.label}
			tabIndex={-1}
			data-tone={props.tone}
			className={styles.root()}
		>
			{renderBody(props, styles)}
		</div>
	);
}

function renderBody(props: OrderSlipProps, styles: ReturnType<typeof orderSlip>): ReactNode {
	switch (props.tone) {
		case "waiting":
			return (
				<p className={styles.wait()}>
					<Hourglass aria-hidden className="size-7" />
					{props.words}
				</p>
			);
		case "asking":
			return (
				<>
					<p className={styles.question()}>
						<b className={styles.title()}>{props.title}</b>
						{props.words}
					</p>
					<div className={styles.actions()}>{props.actions}</div>
				</>
			);
		case "ready":
		case "short":
			return (
				<>
					<div className={styles.goods()}>{props.goods}</div>
					<p className={styles.pay()}>
						<span className="sr-only">{props.pay.words}</span>
						<span aria-hidden className={styles.payPart()}>
							<Coin size="sm" />
							{props.pay.coins}
						</span>
						<span aria-hidden className={styles.payPart()}>
							<Sprite id="xp" alt="" className="size-4" />
							{props.pay.xp}
						</span>
					</p>
					<div className={styles.foot()}>{props.foot}</div>
				</>
			);
	}
}

/**
 * The ring a slip shows when it takes focus after the button that held it went away: for keyboard
 * focus only, so a pointer sees none, but a keyboard player sees where focus landed (#612 audit).
 */
const slipFocus =
	"outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid forced-colors:focus-visible:outline-[Highlight]";

const orderSlip = tv({
	slots: {
		// 178 px: the prototype's height, three goods with their counts, the pay and the foot.
		root: `grid h-[178px] grid-rows-[minmax(0,1fr)_auto_auto] gap-1.5 rounded-lg text-ink forced-colors:border-[CanvasText] ${slipFocus}`,
		// Into the slip's side padding, with no gap (each good's 44 px holds its own air), so three
		// 44 px goods fit a slip 140 px wide: two slips across an 18 rem well (#1217 review).
		goods: "-mx-1 grid auto-cols-fr grid-flow-col content-center items-start justify-center",
		pay: "flex items-center justify-center gap-3 border-t border-dashed border-scene-wall-2 pt-1.5 text-sm leading-5 font-bold tabular-nums",
		payPart: "inline-flex items-center gap-1",
		// The bin's 44 px beside a Deliver that fills the rest.
		foot: "grid grid-cols-[2.75rem_minmax(0,1fr)] gap-0.5",
		wait: "row-span-3 grid content-center justify-items-center gap-1 text-center text-xs font-bold text-muted tabular-nums",
		question: "text-sm leading-[1.35]",
		title: "mb-1 block font-display text-base leading-tight font-semibold",
		actions: "row-span-2 grid content-end gap-1.5",
	},
	variants: {
		tone: {
			ready: { root: "border border-transparent bg-card px-2 pt-3 pb-2 shadow-raised" },
			// Between linen and oatmeal (`card` 40% into `inset`), so it sinks back from the ready ones.
			short: {
				root: "border border-edge px-2 pt-3 pb-2 bg-[color-mix(in_srgb,var(--color-card)_40%,var(--color-inset))]",
			},
			waiting: { root: "border-2 border-dashed border-scene-wall-2 bg-transparent p-2.5" },
			asking: { root: "border border-danger bg-card px-2 pt-2.5 pb-2" },
		},
	},
});
