import type { ReactElement, ReactNode, RefObject } from "react";
import {
	Dialog as AriaDialog,
	Popover as AriaPopover,
	DialogTrigger,
	OverlayArrow,
} from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { ModalHeader } from "./modalHeader";
import { raised } from "./shared";

export interface PopoverProps {
	/** The element that opens it: a `Button` or an `IconButton`. */
	trigger: ReactElement;
	/**
	 * Shown in the shared header (#1051), as its heading and accessible name; only the accessible
	 * name when `isHeadingHidden`.
	 */
	title: string;
	/** Content, or a function of `close`, for a button inside that closes the popover. */
	children: ReactNode | ((close: () => void) => ReactNode);
	/**
	 * Where it opens; it flips to the other side where that one has no room, and always stays
	 * inside the screen. `top` keeps a strip over the map piece it acts on (#1091). @default "bottom"
	 */
	placement?: "top" | "bottom";
	/**
	 * Drops the whole header, heading and × both, for a strip of choices over the piece it acts on,
	 * whose trigger already says what it is (#1139). It still closes on a press outside it and on
	 * Escape. @default false
	 */
	isHeadingHidden?: boolean;
	/**
	 * Whether it shows, for an owner that draws something else by it (#1345); the owner then answers
	 * `onOpenChange`. Without it, the popover keeps its own state.
	 */
	open?: boolean;
	/**
	 * What it stands beside, for a trigger still on its way there: the popover places itself as it
	 * opens and doesn't follow a moving piece (#1439). @default the trigger
	 */
	anchor?: RefObject<Element | null> | undefined;
	/** Called as its trigger, its ×, Escape or a press outside opens or closes it. */
	onOpenChange?: (isOpen: boolean) => void;
}

export function Popover({
	trigger,
	title,
	children,
	placement = "bottom",
	isHeadingHidden = false,
	open: isOpen,
	anchor,
	onOpenChange,
}: PopoverProps) {
	const styles = popover();
	return (
		<DialogTrigger
			{...(isOpen === undefined ? {} : { isOpen })}
			{...(onOpenChange === undefined ? {} : { onOpenChange })}
		>
			{trigger}
			<AriaPopover
				offset={12}
				placement={placement}
				className={styles.root()}
				{...(anchor === undefined ? {} : { triggerRef: anchor })}
			>
				<OverlayArrow className="group">
					<svg
						width={16}
						height={8}
						viewBox="0 0 16 8"
						aria-hidden="true"
						className={styles.arrow()}
					>
						<path d="M0 0 L8 8 L16 0" />
					</svg>
				</OverlayArrow>
				{/* Named by aria-label as well as its heading: the BASE-05 probe finds the popover by
				    it (e2e/prediction.test.ts). */}
				<AriaDialog aria-label={title} className={styles.dialog()}>
					{({ close }) => (
						<>
							{!isHeadingHidden && <ModalHeader title={title} />}
							{typeof children === "function" ? children(close) : children}
						</>
					)}
				</AriaDialog>
			</AriaPopover>
		</DialogTrigger>
	);
}

/**
 * Overlays fade in; they only slide or scale when motion is allowed (DESIGN.md, Motion). A fading
 * popover takes no pointer, so a gesture that closed it hits what lies under it (#1134).
 */
const enterExit =
	"transition-[opacity,translate,scale] duration-(--duration-base) ease-out data-entering:opacity-0 data-exiting:pointer-events-none data-exiting:opacity-0";

const popover = tv({
	slots: {
		root: `${raised} ${enterExit} max-w-[min(20rem,calc(100vw-2rem))] rounded-xl shadow-float motion-safe:data-[placement=bottom]:data-entering:-translate-y-1 motion-safe:data-[placement=top]:data-entering:translate-y-1`,
		// React Aria caps the popover's height at the space beside its trigger; the content scrolls
		// inside that cap, so a tall pen popover on a phone on its side keeps its buttons reachable
		// (#612 audit).
		dialog: "grid max-h-[inherit] gap-3 overflow-y-auto overscroll-contain p-4 outline-none",
		arrow:
			"block fill-card forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText] group-data-[placement=bottom]:rotate-180 group-data-[placement=left]:-rotate-90 group-data-[placement=right]:rotate-90",
	},
});
