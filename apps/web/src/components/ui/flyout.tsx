import {
	useLayoutEffect,
	useState,
	type CSSProperties,
	type PointerEventHandler,
	type ReactNode,
	type RefObject,
} from "react";
import { Dialog as AriaDialog, Popover as AriaPopover } from "react-aria-components";
import { tv } from "tailwind-variants/lite";

import { raised } from "./shared";

export interface FlyoutProps {
	/** The piece it stands under, its start edges lined up with it. */
	readonly triggerRef: RefObject<Element | null>;
	/**
	 * A piece inside the trigger whose left and right edges the card lines up with, kept so as the
	 * page resizes; on a phone the card keeps its own width and the trigger's start (#1245).
	 */
	readonly alignRef?: RefObject<Element | null>;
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
 * press alone, and `HoverCard`, which takes no focus for the pinned case. Lined up with `alignRef`,
 * its shift and width are measured into CSS variables the `phone` variant ignores (#1245), so the
 * breakpoint stays in CSS; rejected: React Aria's `crossOffset`, which would need the phone query
 * again in script.
 */
export function Flyout({
	triggerRef,
	alignRef,
	isOpen,
	isPinned,
	onOpenChange,
	label,
	isWide = false,
	onPointerEnter,
	onPointerLeave,
	children,
}: FlyoutProps) {
	const alignment = useAlignment(triggerRef, alignRef, isOpen);
	const styles = flyout({ isWide, isAligned: alignment !== undefined });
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
			{...(alignment === undefined ? {} : { style: alignment })}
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
		root: `${raised} max-w-[calc(100vw-1.5rem)] rounded-xl shadow-float transition-opacity duration-(--duration-base) ease-out data-entering:opacity-0 data-exiting:pointer-events-none data-exiting:opacity-0`,
		body: "grid max-h-[inherit] gap-1.5 overflow-y-auto overscroll-contain p-4 outline-none",
	},
	variants: {
		// `phone-side` comes after `phone` in globals.css, so its width wins on a phone on its side.
		isAligned: {
			true: {
				root: "w-(--flyout-width) translate-x-(--flyout-start) phone:w-72 phone:translate-x-0",
			},
			false: { root: "w-72" },
		},
		isWide: { true: { root: "phone-side:w-120" }, false: {} },
	},
});

/**
 * Where `alignRef`'s piece stands in its trigger, as the CSS variables `--flyout-start` (from the
 * trigger's left edge) and `--flyout-width`, in px; undefined with no piece, until it is measured,
 * or while it is narrower than the card's own 18 rem, where the card keeps that width at the
 * trigger's start so a narrow window or a high zoom never squeezes it (WCAG 1.4.10). A layout
 * effect, so the open card is measured before it paints, and it measures again as the piece or
 * the window resizes.
 */
function useAlignment(
	triggerRef: RefObject<Element | null>,
	alignRef: RefObject<Element | null> | undefined,
	isOpen: boolean,
): CSSProperties | undefined {
	const [box, setBox] = useState<{ start: number; width: number } | null>(null);

	useLayoutEffect(() => {
		const piece = alignRef?.current ?? null;
		const trigger = triggerRef.current;
		if (!isOpen || piece === null || trigger === null) return undefined;

		const measure = () => {
			const pieceBox = piece.getBoundingClientRect();
			const next = isReadable(pieceBox.width)
				? { start: pieceBox.left - trigger.getBoundingClientRect().left, width: pieceBox.width }
				: null;
			// The same box keeps the last state, so a resize that moves nothing renders nothing.
			setBox((last) =>
				last !== null && next !== null && last.start === next.start && last.width === next.width
					? last
					: next,
			);
		};
		measure();
		const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
		observer?.observe(piece);
		window.addEventListener("resize", measure);
		return () => {
			observer?.disconnect();
			window.removeEventListener("resize", measure);
		};
	}, [triggerRef, alignRef, isOpen]);

	if (alignRef === undefined || box === null) return undefined;

	const style: CSSProperties & Record<`--${string}`, string> = {
		"--flyout-start": `${String(box.start)}px`,
		"--flyout-width": `${String(box.width)}px`,
	};
	return style;
}

/** Whether a card this wide, in px, holds the content laid out for the 18 rem card. */
function isReadable(width: number): boolean {
	const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
	return width >= 18 * (Number.isFinite(rem) ? rem : 16);
}
