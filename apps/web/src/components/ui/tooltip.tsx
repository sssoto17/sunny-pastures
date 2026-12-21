import type { ReactElement, ReactNode } from "react";
import { Tooltip as AriaTooltip, TooltipTrigger } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

export interface TooltipProps {
	/** The element it describes: a focusable React Aria button. */
	readonly trigger: ReactElement;
	/** A few words; they describe the trigger for assistive tech too. */
	readonly children: ReactNode;
	/**
	 * Open from outside, as a tap shows it on touch, where there is no hover; with `onOpenChange`,
	 * hover and keyboard focus still ask to open it. Left out, they open it on their own.
	 */
	readonly isOpen?: boolean;
	readonly onOpenChange?: (isOpen: boolean) => void;
	/** `label`: bold at the base size, a name rather than help (#1056's chain). @default "help" */
	readonly tone?: "help" | "label";
}

/** Hover waits this long before the tooltip shows, so a pointer passing over shows nothing. */
const hoverDelayMs = 400;

/**
 * A light tooltip (#1091, admin 14 Dec 2026): a few words on a linen card in ink, with no border
 * and the soft layer of the Float shadow without its edge line, above its trigger. It only adds
 * words to something that already works, so nothing the player needs lives only in it. Pattern:
 * an Adapter over React Aria's Tooltip, which wires hover, focus and `aria-describedby`. Rejected:
 * the `title` attribute, which touch and keyboards never show.
 */
export function Tooltip({ trigger, children, isOpen, onOpenChange, tone = "help" }: TooltipProps) {
	return (
		<TooltipTrigger
			delay={hoverDelayMs}
			closeDelay={0}
			{...(isOpen === undefined ? {} : { isOpen })}
			{...(onOpenChange === undefined ? {} : { onOpenChange })}
		>
			{trigger}
			<AriaTooltip offset={8} data-tone={tone} className={tooltip({ tone })}>
				{children}
			</AriaTooltip>
		</TooltipTrigger>
	);
}

const tooltip = tv({
	base: [
		"max-w-[min(16rem,calc(100vw-2rem))] rounded-lg border border-transparent bg-card px-3 py-1.5 text-ink",
		// Float's soft layer only: no edge line, so the card reads lighter than a popover.
		"shadow-[0_10px_24px_rgb(60_40_20/0.18)] forced-colors:border-[CanvasText]",
		"transition-opacity duration-(--duration-fast) ease-out data-entering:opacity-0 data-exiting:opacity-0",
	].join(" "),
	variants: {
		tone: { help: "text-sm", label: "text-base font-bold" },
	},
});
