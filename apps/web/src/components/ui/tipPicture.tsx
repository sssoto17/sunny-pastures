import { ArrowRight, ArrowUp } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
	Tooltip as AriaTooltip,
	Button,
	OverlayArrow,
	TooltipTrigger,
	type PressEvent,
} from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { focusRing, raised, softShadow } from "./shared";

export interface TipPictureProps {
	/** `big`: a round linen bubble with its name on a pill under it; `small`: a 48 px oatmeal tile. */
	readonly size: "big" | "small";
	readonly picture: ReactNode;
	/** On the small tile's corner: `up` draws an ↑ (an upgrade), any other text itself ("+2"). */
	readonly mark?: string | null;
	readonly name: string;
	/** One sentence: what the thing makes or helps with. */
	readonly line: string;
	/** What goes in and what comes out, as pictures, centred under the line. */
	readonly making?: { readonly from: readonly ReactNode[]; readonly to: ReactNode } | null;
}

/** Shorter than the Tooltip's 400 ms: here the tooltip is what the picture is for (#1293). */
const hoverDelayMs = 200;

/**
 * A picture that says what it is (#1486, decided in #1293): its tooltip has the name, one line and
 * what goes in and comes out. Hover, keyboard focus and a tap each open it, and a press does nothing
 * else; a second tap, a tap elsewhere and Escape close it. Its accessible name is the name and the
 * line, so a screen reader needs no tooltip. Pattern: a presentational atom over React Aria's
 * TooltipTrigger, with the tap as a second reason to be open, as a `Chain` stop's is. Rejected:
 * `Tooltip`, whose few words carry no heading, pictures or arrow, and a Popover, which would take
 * focus from the row of pictures at each one.
 */
export function TipPicture({
	size,
	picture,
	mark = null,
	name,
	line,
	making = null,
}: TipPictureProps) {
	const { isOpen, ...open } = useTip();
	const styles = tipPicture({ size });
	return (
		<TooltipTrigger
			delay={hoverDelayMs}
			closeDelay={0}
			shouldCloseOnPress={false}
			isOpen={isOpen}
			onOpenChange={open.onOpenChange}
		>
			<Button
				aria-label={`${name}. ${line}`}
				data-size={size}
				{...(isOpen ? { "data-open": "" } : {})}
				className={styles.root()}
				onPress={open.onPress}
				onBlur={open.onLeave}
				onHoverEnd={open.onLeave}
			>
				<span className={styles.well()}>
					{picture}
					{mark !== null && (
						<span className={styles.mark()}>
							{mark === "up" ? <ArrowUp className="size-3" strokeWidth={3} /> : mark}
						</span>
					)}
				</span>
				{size === "big" && <span className={styles.name()}>{name}</span>}
			</Button>
			<AriaTooltip offset={10} containerPadding={8} className={styles.tip()}>
				<OverlayArrow className="group">
					<svg
						width={14}
						height={7}
						viewBox="0 0 14 7"
						className="block fill-card group-data-[placement=bottom]:rotate-180 forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText]"
					>
						<path d="M0 0 L7 7 L14 0" />
					</svg>
				</OverlayArrow>
				<strong className={styles.title()}>{name}</strong>
				{line}
				{making !== null && (
					<span aria-hidden className={styles.making()}>
						{making.from.map((part, index) => (
							// The parts never reorder, so their place is their key.
							<span key={index} className={styles.part()}>
								{part}
							</span>
						))}
						<ArrowRight size={16} className="text-muted" />
						<span className={styles.part()}>{making.to}</span>
					</span>
				)}
			</AriaTooltip>
		</TooltipTrigger>
	);
}

/** Open while hovered or focused by keyboard, or since a tap, until something else is pressed. */
function useTip() {
	const [isHinted, setIsHinted] = useState(false);
	const [isTapped, setIsTapped] = useState(false);
	return {
		isOpen: isHinted || isTapped,
		onOpenChange: (isNowOpen: boolean) => {
			setIsHinted(isNowOpen);
			if (!isNowOpen) setIsTapped(false);
		},
		// A mouse is already over the picture, so its click only opens what hover was about to.
		onPress: ({ pointerType }: PressEvent) => {
			setIsTapped((isAlready) => pointerType === "mouse" || !isAlready);
		},
		onLeave: () => {
			setIsTapped(false);
		},
	};
}

const tipPicture = tv({
	slots: {
		root: `group relative cursor-help text-ink select-none ${focusRing}`,
		well: "relative grid grid-rows-1 place-items-center transition-[scale] duration-(--duration-base) ease-out group-data-hovered:scale-[1.07] group-data-open:scale-[1.07] [&>img]:object-contain",
		name: "relative -mt-2.5 rounded-md bg-card px-2.5 py-1 text-center text-sm leading-tight font-bold text-balance shadow-raised",
		mark: "absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-card px-1 text-xs leading-none font-bold text-ink tabular-nums shadow-raised",
		tip: [
			"max-w-58 rounded-lg border border-transparent bg-card px-3.5 py-2.5 text-sm leading-snug text-ink",
			`${softShadow} forced-colors:border-[CanvasText]`,
			"transition-opacity duration-(--duration-fast) ease-out data-entering:opacity-0 data-exiting:opacity-0",
		].join(" "),
		title: "block text-base leading-snug font-bold",
		making: "mt-3 mb-0.5 flex items-center justify-center gap-1.5",
		part: "grid size-7.5 grid-rows-1 place-items-center *:size-full *:object-contain",
	},
	variants: {
		size: {
			big: {
				root: "grid w-full justify-items-center rounded-lg",
				well: `${raised} size-25 rounded-full shadow-float @min-[43.75rem]:size-33 [&>:not(span)]:size-[74%] [&>svg]:size-[38%]!`,
			},
			small: {
				root: "block rounded-lg",
				well: "size-12 rounded-lg bg-inset forced-colors:border forced-colors:border-[CanvasText] [&>img]:size-8.5 [&>svg]:size-6",
			},
		},
	},
});
