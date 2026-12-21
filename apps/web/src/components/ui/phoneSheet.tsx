import { X } from "lucide-react";
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { tv } from "tailwind-variants/lite";

import { IconButton } from "./button";

export interface PhoneSheetProps {
	/** The sheet's name ("Recipes"); its close button is "Close recipes". */
	readonly label: string;
	/** On a phone, open slides it up; closed, it is out of sight and out of reach. */
	readonly isOpen: boolean;
	/** Where its top stops on a phone, in px from its positioned parent's top: just under a row. */
	readonly top: number;
	readonly onClose: () => void;
	readonly children: ReactNode;
}

/** A drag down the grab bar further than this, in px, closes the sheet. */
const swipeClose = 48;

/**
 * A sheet inside a building's panel, on a phone only (#1144, decided in #1055): it slides up over the
 * panel's lower rows, edge to edge over its 16 px padding, to just under the row that opened it,
 * and the × or a swipe down its grab bar,
 * by touch or a mouse, closes it. On a desktop it is a plain section in the panel's flow, always
 * shown, with no bar. Pattern: a presentational atom; its owner holds the open state and the top.
 * Rejected: a second modal over the panel, which would hide the row it belongs under.
 */
export function PhoneSheet({ label, isOpen, top, onClose, children }: PhoneSheetProps) {
	const styles = phoneSheet();
	const style: CSSProperties & Record<"--sheet-top", string> = {
		"--sheet-top": `${String(top)}px`,
	};
	const handleDown = (event: PointerEvent<HTMLElement>) => {
		// The panel is a portal: through React the press would reach the map behind it and pan it.
		event.stopPropagation();
		const start = event.clientY;
		// The drag's end, wherever it lands: a mouse leaves the bar as it drags, unlike a touch.
		window.addEventListener(
			"pointerup",
			(end) => {
				if (end.clientY - start > swipeClose) onClose();
			},
			{ once: true },
		);
	};
	return (
		<section aria-label={label} data-open={isOpen} style={style} className={styles.root()}>
			<div className={styles.bar()}>
				<span aria-hidden data-grab onPointerDown={handleDown} className={styles.grab()} />
				<IconButton label={`Close ${label.toLowerCase()}`} onPress={onClose}>
					<X aria-hidden size={20} />
				</IconButton>
			</div>
			{children}
		</section>
	);
}

const phoneSheet = tv({
	slots: {
		root: [
			"grid content-start gap-3",
			"max-sm:absolute max-sm:-inset-x-4 max-sm:top-(--sheet-top) max-sm:-bottom-4 max-sm:z-10 max-sm:overflow-auto max-sm:overscroll-contain",
			"max-sm:rounded-t-xl max-sm:border max-sm:border-transparent max-sm:bg-card max-sm:px-4 max-sm:pb-4 max-sm:shadow-float forced-colors:max-sm:border-[CanvasText]",
			"max-sm:transition-[translate,visibility] max-sm:duration-(--duration-slow) max-sm:ease-out",
			"max-sm:data-[open=false]:invisible max-sm:data-[open=false]:translate-y-full motion-reduce:max-sm:transition-none",
		].join(" "),
		bar: "relative flex h-11 items-center justify-end sm:hidden",
		// A wide strip to drag, with a short pill in its middle to show it can be.
		grab: "absolute inset-y-0 left-1/2 w-32 -translate-x-1/2 cursor-grab touch-none before:absolute before:top-2 before:left-1/2 before:h-1.5 before:w-10 before:-translate-x-1/2 before:rounded-full before:bg-edge active:cursor-grabbing",
	},
});
