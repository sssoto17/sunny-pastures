import { Meter as AriaMeter, Label } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

export interface MeterProps {
	label: string;
	value: number;
	max: number;
	/** The value as words, shown and announced in place of the default percentage. */
	valueLabel?: string;
}

export function Meter({ label, value, max, valueLabel }: MeterProps) {
	const styles = meter();
	return (
		<AriaMeter
			value={value}
			minValue={0}
			maxValue={max}
			valueLabel={valueLabel}
			className={styles.root()}
		>
			{({ valueText, percentage }) => (
				<>
					<Label className={styles.label()}>{label}</Label>
					<span className={styles.value()}>{valueText}</span>
					<div data-meter-track="" className={styles.track()}>
						<div
							data-meter-fill=""
							className={styles.fill()}
							style={{ width: `${String(percentage)}%` }}
						/>
					</div>
				</>
			)}
		</AriaMeter>
	);
}

const meter = tv({
	slots: {
		root: "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1",
		label: "text-sm font-bold",
		value: "text-sm text-muted tabular-nums",
		track:
			"col-span-2 h-2 overflow-hidden rounded-full border border-transparent bg-inset forced-colors:border-[CanvasText]",
		// The fill is the meter's information, so in forced colours it keeps a system colour
		// (Highlight) instead of vanishing into Canvas; that is what forced-color-adjust is for (#842).
		fill: "h-full rounded-full bg-success forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none",
	},
});
