import type { PointerEventHandler, ReactNode, RefObject } from "react";
import { Dialog as AriaDialog, Popover as AriaPopover } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { raised } from "./shared";

export interface FlyoutProps {
	/** The piece it stands under, its start edges lined up with it. */
	readonly triggerRef: RefObject<Element | null>;
	readonly isOpen: boolean;
	/**
	 * Pinned by a press: a dialog that takes focus and closes on Escape or a press outside it.
	 * Otherwise a card the pointer holds open, which takes no focus and leaves the page as it is.
	 */
	readonly isPinned: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
	/** Its accessible name. */
	readonly label: string;
	/** 480 px wide on a phone on its side, where its content stands in two columns. @default false */
	readonly isWide?: boolean;
	readonly onPointerEnter?: PointerEventHandler;
	readonly onPointerLeave?: PointerEventHandler;
	readonly children: ReactNode;
}

/**
 * A card under a HUD piece (#1132's Resolution, the XP card; #1177): 18 rem wide, linen on the
 * float shadow, with no arrow, 10 px under its piece. A mouse resting on the piece opens it as a
 * card it holds open; a press pins it as a dialog. Pattern: an atom over React Aria's controlled
 * popover, which keeps it on the screen; rejected: the `Popover` atom, whose trigger opens it by a
 * press alone, and `HoverCard`, which takes no focus for the pinned case.
 */
export function Flyout({
	triggerRef,
	isOpen,
	isPinned,
	onOpenChange,
	label,
	isWide = false,
	onPointerEnter,
	onPointerLeave,
	children,
}: FlyoutProps) {
	const styles = flyout({ isWide });
	const handlers = { onPointerEnter, onPointerLeave };
	return (
		<AriaPopover
			triggerRef={triggerRef}
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isNonModal={!isPinned}
			placement="bottom start"
			offset={10}
			containerPadding={12}
			className={styles.root()}
		>
			{isPinned ? (
				<AriaDialog aria-label={label} className={styles.body()} {...handlers}>
					{children}
				</AriaDialog>
			) : (
				<div role="group" aria-label={label} className={styles.body()} {...handlers}>
					{children}
				</div>
			)}
		</AriaPopover>
	);
}

const flyout = tv({
	slots: {
		root: `${raised} w-72 max-w-[calc(100vw-1.5rem)] rounded-xl shadow-float transition-opacity duration-(--duration-base) ease-out data-entering:opacity-0 data-exiting:pointer-events-none data-exiting:opacity-0`,
		body: "grid max-h-[inherit] gap-1.5 overflow-y-auto overscroll-contain p-4 outline-none",
	},
	variants: { isWide: { true: { root: "phone-side:w-120" }, false: {} } },
});
