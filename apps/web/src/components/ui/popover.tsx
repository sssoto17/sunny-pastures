import type { ReactElement, ReactNode } from "react";
import {
	Dialog as AriaDialog,
	Popover as AriaPopover,
	DialogTrigger,
	OverlayArrow,
} from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { raised } from "./shared";

export interface PopoverProps {
	/** The element that opens it: a `Button` or an `IconButton`. */
	trigger: ReactElement;
	/** The popover's accessible name. */
	label: string;
	/** Content, or a function of `close`, for a button inside that closes the popover. */
	children: ReactNode | ((close: () => void) => ReactNode);
}

export function Popover({ trigger, label, children }: PopoverProps) {
	const styles = popover();
	return (
		<DialogTrigger>
			{trigger}
			<AriaPopover offset={12} className={styles.root()}>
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
				<AriaDialog aria-label={label} className={styles.dialog()}>
					{typeof children === "function" ? ({ close }) => children(close) : children}
				</AriaDialog>
			</AriaPopover>
		</DialogTrigger>
	);
}

/** Overlays fade in; they only slide or scale when motion is allowed (DESIGN.md, Motion). */
const enterExit =
	"transition-[opacity,translate,scale] duration-(--duration-base) ease-out data-entering:opacity-0 data-exiting:opacity-0";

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
