"use client";

import {
	cloneElement,
	useEffect,
	useRef,
	useState,
	type MouseEvent,
	type PointerEvent,
	type ReactElement,
} from "react";

import { selectFacility } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { GoodPicture, RingBadge } from "@/components/ui";

import { LotCue, useLotCue } from "./cue";
import { FacilityDialog } from "./dialog";
import { FacilityHover } from "./hover";
import { findHead } from "./view";

/**
 * A bought facility on the map (#1144, admin 14 Dec 2026, decided in #1055; ADR-0010, "a button for
 * a dialog"; MUST-03). A press opens its dialog. A desktop hover grows its card out of the working
 * badge, with the queue; on a phone, where nothing hovers, a long press shows the card's head
 * alone, below the building, clear of the goods token above it. While a job runs, the building
 * breathes and its badge shows what it makes, ringed by its progress. Pattern: a container component
 * over the store's selectors; the dialog's state lives here, so the hover closing doesn't close it. Rejected: the popover with an "Open" button before the dialog (#1054), one tap
 * more for every job; a tap for the head on a phone, which would cost the press its dialog.
 */
export interface FacilityPopoverProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The lot's label ("Feed mill"), which names the card and the dialog. */
	readonly label: string;
	/** The lot's `SpriteButton`, which opens the dialog. */
	readonly trigger: ReactElement;
}

/** How long a touch holds still before it shows the head (#1144, the lane's call). */
const longPressMs = 500;
/** How far a touch may move and still be a long press, in px: further, it pans the map. */
const longPressSlop = 10;
/** The hover card stays this long after the pointer leaves, so it can cross onto the card. */
const hoverCloseMs = 300;

/**
 * Where the hover card stands: its disc's middle (8 px plus 24 px in) on the badge's, which sits
 * over the lot's top right corner, 12 px past it and 24 px above.
 */
const hoverPlace = { pointerEvents: "auto", translate: "-44px 8px" } as const;

/** The props of the map's `SpriteButton` the facility sets. */
interface FacilityButtonProps {
	readonly onPress?: () => void;
	readonly onHoverChange?: (isHovering: boolean) => void;
	readonly motion?: "breathe";
}

export function FacilityPopover({ index, label, trigger }: FacilityPopoverProps) {
	const facility = useFarm(selectFacility(index));
	const [isOpen, setIsOpen] = useState(false);
	const hover = useHover();
	const press = useLongPress();
	const cue = useLotCue();
	if (facility === null) return trigger;

	const isWorking = facility.jobs.some((job) => job.status === "running");
	const handleOpen = () => {
		hover.close();
		setIsOpen(true);
	};
	const button = cloneElement(trigger as ReactElement<FacilityButtonProps>, {
		onPress: () => {
			if (!press.wasLong()) handleOpen();
		},
		onHoverChange: hover.change,
		...(isWorking ? { motion: "breathe" as const } : {}),
	});
	return (
		<span className="relative block" {...press.handlers}>
			{isWorking && !hover.isShown && <WorkingBadge index={index} />}
			{button}
			{hover.isShown && !isOpen && (
				// The card's disc lands on the badge: 8 px in from the card's corner. The lot lets presses
				// through (#699); the card takes them.
				<span className="absolute bottom-full left-full z-20" style={hoverPlace}>
					<FacilityHover
						index={index}
						label={label}
						body="queue"
						onAdd={handleOpen}
						onPointerEnter={hover.keep}
						onPointerLeave={hover.leave}
					/>
				</span>
			)}
			{press.isShown && !isOpen && (
				<span
					className="absolute top-full left-1/2 z-20 mt-2 -translate-x-1/2"
					style={{ pointerEvents: "auto" }}
				>
					<FacilityHover index={index} label={label} />
				</span>
			)}
			<LotCue cue={cue.cue} announcement={cue.announcement} />
			<FacilityDialog
				index={index}
				label={label}
				isOpen={isOpen}
				onOpenChange={setIsOpen}
				onQueued={cue.queued}
				onRefused={cue.refused}
			/>
		</span>
	);
}

/**
 * The working building's badge, over its top right (#1055): what the running job makes, ringed by
 * its progress. Its own leaf, as the only part of the lot that reads the clock (#1002, decision 3).
 */
function WorkingBadge({ index }: Pick<FacilityPopoverProps, "index">) {
	const facility = useFarm(selectFacility(index));
	const now = useFarm((s) => s.now);
	const head = facility === null ? null : findHead(facility, index, now);
	if (head?.good === null || head === null) return null;

	return (
		<span className="pointer-events-none absolute right-0 bottom-full z-10 translate-x-1/4">
			<RingBadge picture={<GoodPicture id={head.good} size="xs" />} progress={head.progress} />
		</span>
	);
}

/** The hover card's state: shown while a mouse is over the building or the card. */
function useHover() {
	const [isShown, setIsShown] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const clear = () => {
		if (timer.current !== null) clearTimeout(timer.current);
		timer.current = null;
	};
	useEffect(() => clear, []);

	const keep = () => {
		clear();
		setIsShown(true);
	};
	const leave = () => {
		clear();
		timer.current = setTimeout(() => {
			timer.current = null;
			setIsShown(false);
		}, hoverCloseMs);
	};
	const close = () => {
		clear();
		setIsShown(false);
	};
	return {
		isShown,
		keep,
		leave,
		close,
		change: (isHovering: boolean) => {
			if (isHovering) keep();
			else leave();
		},
	};
}

/**
 * A touch held still on the building shows the head (#1144): the lane's call for the issue's open
 * touch trigger. A press that was long doesn't also open the dialog; the head closes on the next
 * touch anywhere. Pattern: pointer events caught on the lot's box on their way down, since the
 * button's own press stops them bubbling, and effects only for the timer and the document's
 * listener (the outside world).
 */
function useLongPress() {
	const [isShown, setIsShown] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const origin = useRef<{ x: number; y: number } | null>(null);
	const wasLong = useRef(false);
	const cancel = () => {
		if (timer.current !== null) clearTimeout(timer.current);
		timer.current = null;
		origin.current = null;
	};
	useEffect(() => cancel, []);
	useEffect(() => {
		if (!isShown) return;

		const hide = () => {
			setIsShown(false);
		};
		// The touch that opened it is over; the next one, anywhere, closes it.
		document.addEventListener("pointerdown", hide, { once: true });
		return () => {
			document.removeEventListener("pointerdown", hide);
		};
	}, [isShown]);

	return {
		isShown,
		wasLong: () => {
			const isLong = wasLong.current;
			wasLong.current = false;
			return isLong;
		},
		handlers: {
			onPointerDownCapture: (event: PointerEvent) => {
				if (event.pointerType !== "touch") return;

				cancel();
				wasLong.current = false;
				origin.current = { x: event.clientX, y: event.clientY };
				timer.current = setTimeout(() => {
					timer.current = null;
					wasLong.current = true;
					setIsShown(true);
				}, longPressMs);
			},
			onPointerMoveCapture: (event: PointerEvent) => {
				const from = origin.current;
				if (from === null) return;

				const moved = Math.hypot(event.clientX - from.x, event.clientY - from.y);
				if (moved > longPressSlop) cancel();
			},
			onPointerUpCapture: cancel,
			onPointerCancelCapture: cancel,
			// A held touch would open the browser's own menu over the building.
			onContextMenu: (event: MouseEvent) => {
				if (origin.current !== null || wasLong.current) event.preventDefault();
			},
		},
	};
}
