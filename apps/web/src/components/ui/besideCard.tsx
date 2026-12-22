import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
	type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { useBeside } from "./beside";

export interface BesideCardProps {
	readonly className: string;
	/** What the card stands by and follows: the building's box on the map. */
	readonly anchor: RefObject<HTMLElement | null> | undefined;
	readonly isOpen: boolean;
	/** Called by Escape; the header's × is its owner's. */
	readonly onClose: () => void;
	/** The card's React Aria `Dialog`, which takes the focus as it opens and names the card. */
	readonly children: ReactNode;
}

/**
 * The card of a `Dialog` beside its lot on a tablet and a desktop. It isn't modal: the page around
 * it keeps its presses, drags, hovers and focus, with nothing laid over it, and its owner closes it
 * for what the player does there. Pattern: a portal that keeps what a React Aria overlay does and
 * the card still needs: Escape closes it, the focus goes back to where it was, and it
 * fades out before it goes. Rejected: `ModalOverlay` with a clear scrim, which still takes the
 * page's hovers and holds the focus; and the non-modal `Popover`, which holds the focus of a dialog
 * in it too, and closes as a parent of its trigger scrolls.
 */
export function BesideCard({ className, anchor, isOpen, onClose, children }: BesideCardProps) {
	const card = useRef<HTMLDivElement>(null);
	const isGone = useIsGone(isOpen, card);
	useEscape(isOpen, onClose);
	useFocusReturn(isOpen, card, anchor);
	if (isGone) return null;

	return createPortal(
		<PlacedCard card={card} className={className} anchor={anchor} isOpen={isOpen}>
			{children}
		</PlacedCard>,
		document.body,
	);
}

interface PlacedCardProps extends Omit<BesideCardProps, "onClose"> {
	readonly card: RefObject<HTMLDivElement | null>;
}

/** Its own component, as the card follows its anchor only while it is mounted. */
function PlacedCard({ card, className, anchor, isOpen, children }: PlacedCardProps) {
	useBeside(card, anchor);
	return (
		<div
			ref={card}
			className={className}
			inert={!isOpen}
			{...(isOpen ? {} : { "data-exiting": "" })}
		>
			{children}
		</div>
	);
}

/** True once the card has closed and its fade has run, which its `data-exiting` starts. */
function useIsGone(isOpen: boolean, card: RefObject<HTMLElement | null>): boolean {
	const [isGone, setIsGone] = useState(!isOpen);
	// Set during render, as React's docs have it for state that follows a prop.
	if (isOpen && isGone) setIsGone(false);
	useLayoutEffect(() => {
		if (isOpen) return undefined;

		const run = { isLive: true };
		const element = card.current;
		// jsdom has no `getAnimations`: the card goes at once there.
		const fades = typeof element?.getAnimations === "function" ? element.getAnimations() : [];
		if (fades.length === 0) {
			setIsGone(true);
			return undefined;
		}

		void (async () => {
			await Promise.allSettled(fades.map((fade) => fade.finished));
			if (run.isLive) setIsGone(true);
		})();
		return () => {
			run.isLive = false;
		};
	}, [isOpen, card]);
	return !isOpen && isGone;
}

/**
 * Escape closes the card wherever the focus is, since the page keeps it too. Heard on the window,
 * past React's own listeners, so an overlay above the card that takes the Escape keeps it.
 */
function useEscape(isOpen: boolean, onClose: () => void): void {
	const close = useRef(onClose);
	useLayoutEffect(() => {
		close.current = onClose;
	});
	useEffect(() => {
		if (!isOpen) return undefined;

		const handleKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") close.current();
		};
		window.addEventListener("keydown", handleKey);
		return () => {
			window.removeEventListener("keydown", handleKey);
		};
	}, [isOpen]);
}

/**
 * As the card closes with the focus in it, the focus goes back to what had it as the card opened,
 * or to the lot's own button when that has gone (WCAG 2.4.3). Focus the player has moved, onto the
 * map or into the next panel, stays where it is.
 */
function useFocusReturn(
	isOpen: boolean,
	card: RefObject<HTMLElement | null>,
	anchor: BesideCardProps["anchor"],
): void {
	const opener = useRef<Element | null>(null);
	useLayoutEffect(() => {
		if (!isOpen) return undefined;

		opener.current = document.activeElement;
		const element = card.current;
		const lot = anchor?.current ?? null;
		return () => {
			// A frame later, once a panel opened by the same press has taken the focus.
			requestAnimationFrame(() => {
				const active = document.activeElement;
				const isFree =
					active === null || active === document.body || (element?.contains(active) ?? false);
				if (!isFree) return;

				const from = opener.current;
				const hasOpener = from?.isConnected === true && from !== document.body;
				const target = hasOpener ? from : (lot?.querySelector("button") ?? null);
				if (target instanceof HTMLElement) target.focus();
			});
		};
	}, [isOpen, card, anchor]);
}
