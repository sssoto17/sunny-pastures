import { Meter as AriaMeter, Label } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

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
	/**
	 * The fill warns as it fills (#1264): honey brown from 80%, brick when full. For a store's
	 * capacity; off where a full meter is good news (a plot's growth, a pen). @default false
	 */
	warn?: boolean;
	/** The surface the meter sits on: on `inset` (oatmeal) its track is linen (#1264). @default "card" */
	surface?: "card" | "inset";
	/**
	 * With `warn`, the fill also moves to a new share in 400 ms, as an upgrade raises a store's
	 * capacity (#1265); off where the value moves each second (a plot's growth). @default false
	 */
	grows?: boolean;
}

interface InlineMeterProps extends MeterBaseProps {
	/**
	 * A 20 px bar with its value centred in it (#1132's Resolution, the XP card), white on the
	 * fill and dark on the rest. The label names the meter for assistive tech only, and
	 * `valueLabel` is announced in full.
	 */
	variant: "inline";
	/** The value, short, in the bar; hidden from assistive tech, which hears `valueLabel`. */
	shortValue: string;
}

export type MeterProps = CardMeterProps | InlineMeterProps;

/**
 * A meter (ADR-0010, section 6). Pattern: one atom with a closed set of layouts keyed on `variant`,
 * so the XP card's bar shares React Aria's meter semantics with the cards' (#1016, #1177);
 * rejected: a HUD-only copy on raw React Aria, which features may not import. The `hud` variant,
 * the Level meter, gave way to the player panel's `ProfileButton` (#1177). The warn tone and the
 * inset surface are options a caller turns on (#1264), not variants of their own, since they set
 * colours on the card layout; rejected: a tone on by default, which would turn a ripe plot red.
 */
export function Meter(props: MeterProps) {
	const { label, value, max, valueLabel } = props;
	const styles =
		props.variant === "inline"
			? meter({ variant: "inline" })
			: meter({
					variant: "card",
					tone: props.warn ? findTone(value, max) : "plain",
					surface: props.surface ?? "card",
					grows: props.grows ?? false,
				});
	return (
		<AriaMeter
			value={value}
			minValue={0}
			maxValue={max}
			valueLabel={valueLabel}
			{...(props.variant === "inline" ? { "aria-label": label } : {})}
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
				return props.variant === "inline" ? (
					// The value twice: dark over the track, and white over the fill, whose layer is
					// clipped to the value, so each digit reads wherever the fill ends (#1132).
					<div data-meter-track="" className={styles.track()}>
						<span aria-hidden className={styles.value()}>
							{props.shortValue}
						</span>
						<span
							aria-hidden
							data-meter-fill=""
							className={styles.fill()}
							style={{ clipPath: `inset(0 ${String(100 - percentage)}% 0 0)` }}
						>
							{props.shortValue}
						</span>
					</div>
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

/** The warn tone's step for a value: `ok` below 80% of the maximum, `near` from 80%, `full` at it. */
function findTone(value: number, max: number): "ok" | "near" | "full" {
	if (value >= max) return "full";
	return value >= max * 0.8 ? "near" : "ok";
}

const meter = tv({
	slots: {
		root: "",
		label: "text-sm font-bold",
		value: "tabular-nums",
		track:
			"overflow-hidden rounded-full border border-transparent forced-colors:border-[CanvasText]",
		// The fill is the meter's information, so in forced colours it keeps a system colour
		// (Highlight) instead of vanishing into Canvas; that is what forced-color-adjust is for (#842).
		fill: "h-full rounded-full forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none",
	},
	variants: {
		variant: {
			card: {
				root: "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1",
				value: "text-sm text-muted",
				track: "col-span-2 h-2",
			},
			inline: {
				root: "block min-w-0 flex-1",
				track: "relative block h-5 text-center text-xs leading-5 font-bold whitespace-nowrap",
				value: "block text-ink",
				fill: "absolute inset-0 text-on-accent transition-[clip-path] duration-(--duration-slow) ease-out",
			},
		},
		// Each tone sets the fill's one colour, so no two backgrounds compete in the class list.
		tone: {
			plain: { fill: "bg-success" },
			ok: { fill: "bg-success" },
			near: { fill: "bg-warning" },
			full: { fill: "bg-danger" },
		},
		// Oatmeal under oatmeal can't be seen, so on an inset surface the track is linen (#1264).
		surface: {
			card: { track: "bg-inset" },
			inset: { track: "bg-card" },
		},
		grows: { true: {}, false: {} },
	},
	compoundVariants: [
		{
			tone: ["ok", "near", "full"],
			grows: false,
			class: { fill: "transition-colors duration-(--duration-base) ease-out" },
		},
		// A store's fill also moves to its new share in 400 ms as an upgrade raises its capacity
		// (#1265, the prototype's meter-grow); its colour still changes in 240 ms (#1264).
		{
			tone: ["ok", "near", "full"],
			grows: true,
			class: {
				fill: "transition-[width,background-color] duration-[var(--duration-slow),var(--duration-base)] ease-out",
			},
		},
	],
	defaultVariants: { tone: "plain", surface: "card", grows: false },
});
