import type { ReactNode } from "react";
import { Meter as AriaMeter, Label } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { hudPiece, hudPill } from "./shared";

interface MeterBaseProps {
	label: string;
	value: number;
	max: number;
	/** The value as words, shown and announced in place of the default percentage. */
	valueLabel?: string;
}

interface CardMeterProps extends MeterBaseProps {
	/** The labelled bar for cards and popovers. @default "card" */
	variant?: "card";
}

interface HudMeterProps extends MeterBaseProps {
	/**
	 * A HUD piece (#907): a round token over a pill's left end, and the bar on the pill. The label
	 * names the meter for assistive tech only, and `valueLabel` is announced in full.
	 */
	variant: "hud";
	/** Shown on the token. */
	token: ReactNode;
	/** The value, short, beside the bar; hidden from assistive tech, which hears `valueLabel`. */
	shortValue: string;
}

export type MeterProps = CardMeterProps | HudMeterProps;

/**
 * A meter (ADR-0010, section 6). Pattern: one atom with a closed set of layouts keyed on `variant`,
 * so the HUD's Level meter shares React Aria's meter semantics with the cards' (#1016); rejected: a
 * HUD-only copy on raw React Aria, which features may not import.
 */
export function Meter(props: MeterProps) {
	const { label, value, max, valueLabel } = props;
	const styles = meter({ variant: props.variant ?? "card" });
	return (
		<AriaMeter
			value={value}
			minValue={0}
			maxValue={max}
			valueLabel={valueLabel}
			{...(props.variant === "hud" ? { "aria-label": label } : {})}
			className={styles.root()}
		>
			{({ valueText, percentage }) => {
				const bar = (
					<div data-meter-track="" className={styles.track()}>
						<div
							data-meter-fill=""
							className={styles.fill()}
							style={{ width: `${String(percentage)}%` }}
						/>
					</div>
				);
				return props.variant === "hud" ? (
					<>
						<span aria-hidden className={styles.token()}>
							{props.token}
						</span>
						<div className={styles.pill()}>
							{bar}
							<span aria-hidden className={styles.value()}>
								{props.shortValue}
							</span>
						</div>
					</>
				) : (
					<>
						<Label className={styles.label()}>{label}</Label>
						<span className={styles.value()}>{valueText}</span>
						{bar}
					</>
				);
			}}
		</AriaMeter>
	);
}

const meter = tv({
	slots: {
		root: "",
		label: "text-sm font-bold",
		value: "text-sm tabular-nums",
		track:
			"overflow-hidden rounded-full border border-transparent bg-inset forced-colors:border-[CanvasText]",
		// The fill is the meter's information, so in forced colours it keeps a system colour
		// (Highlight) instead of vanishing into Canvas; that is what forced-color-adjust is for (#842).
		fill: "h-full rounded-full bg-success forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none",
		token: "",
		pill: "",
	},
	variants: {
		variant: {
			card: {
				root: "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1",
				value: "text-muted",
				track: "col-span-2 h-2",
			},
			// The token is ringed in linen so it lifts off the pill.
			hud: {
				root: "flex min-w-0 items-center",
				token: `${hudPiece} rounded-full border-3 border-card bg-success font-display text-xl leading-none font-semibold text-on-accent shadow-raised tabular-nums forced-colors:border-[CanvasText]`,
				pill: `${hudPill} -ml-5 h-11 flex-1 gap-2 pr-4 pl-7`,
				track: "h-3 min-w-12 flex-1",
				fill: "transition-[width] duration-(--duration-slow) ease-out",
				value: "font-bold whitespace-nowrap",
			},
		},
	},
});
