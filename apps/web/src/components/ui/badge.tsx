import { useEffect, useState, type ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

export type BadgeTone = "neutral" | "attention" | "success";

export interface BadgeProps {
	/** @default "neutral" */
	tone?: BadgeTone;
	/** Casts a warm drop shadow, for a badge standing on the map rather than on a card (#1016). */
	isLifted?: boolean;
	children: ReactNode;
}

/** One pulse of an attention cue, in ms: `--duration-cue`, which animates `[data-pulse]` (admin, 4 Dec; #611). */
const pulseCycleMs = 1600;
/** An attention cue pulses this many cycles after it appears, then rests (ADR-0010). */
const pulseCycles = 3;

/**
 * An `attention` badge sets `data-pulse` for its first `pulseCycles` cycles, then rests (ADR-0010,
 * "Accessibility bar"). Under `prefers-reduced-motion: reduce` it never sets it.
 */
export function Badge({ tone = "neutral", isLifted = false, children }: BadgeProps) {
	const isPulsing = usePulse(tone === "attention");
	return (
		<span
			data-tone={tone}
			{...(isPulsing ? { "data-pulse": "" } : {})}
			{...(isLifted ? { "data-lifted": "" } : {})}
			className={badge({ tone, isLifted })}
		>
			{children}
		</span>
	);
}

/** True for the first cycles after mount while `isOn`; never under reduced motion. */
function usePulse(isOn: boolean): boolean {
	const [isPulsing, setIsPulsing] = useState(false);
	useEffect(() => {
		const isStill =
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (!isOn || isStill) return;

		setIsPulsing(true);
		const timer = setTimeout(() => {
			setIsPulsing(false);
		}, pulseCycles * pulseCycleMs);
		return () => {
			clearTimeout(timer);
		};
	}, [isOn]);
	return isPulsing;
}

/** The attention pulse runs only while data-pulse is set, and only without reduced motion. */
const badge = tv({
	base: "inline-flex min-w-6 items-center justify-center rounded-full border border-transparent px-2 py-0.5 text-xs leading-normal font-bold tabular-nums forced-colors:border-[CanvasText]",
	variants: {
		tone: {
			neutral: "bg-inset text-ink",
			attention:
				"bg-accent text-on-accent data-pulse:animate-cue forced-colors:border-2 forced-colors:border-[Highlight]",
			success: "bg-success text-on-accent",
		} satisfies Record<BadgeTone, string>,
		// The warm brown of DESIGN.md's shadows, following the pill's outline.
		isLifted: { true: "drop-shadow-[0_2px_4px_rgb(60_40_20/0.25)]", false: "" },
	},
});
