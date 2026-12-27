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
import {
	LotBadge,
	LotFloat,
	useHoverCard,
	type LotBadgeProps,
	type LotFocusProps,
} from "@/components/lotFloat";
import { useOpenState, type OpenState } from "@/components/ui";

import { LotCue, useLotCue } from "./cue";
import { FacilityDialog } from "./dialog";
import { FacilityHover } from "./hover";
import { findHead } from "./view";

/**
 * A bought facility on the map (#1144, admin 14 Dec 2026, decided in #1055; ADR-0010, "a button for
 * a dialog"; MUST-03). A press opens its dialog. A desktop hover on the working badge grows its card
 * out of it, with the queue (#1369); on a phone, where nothing hovers, a long press shows the
 * card's head alone, below the building, clear of the goods token above it. While a job runs, the
 * building breathes and its badge shows what it makes, ringed by its progress. Pattern: a container
 * component over the store's selectors; the dialog's state lives here, so the hover closing doesn't
 * close it. Rejected: the popover with an "Open" button before the dialog (#1054), one tap more for
 * every job; a tap for the head on a phone, which would cost the press its dialog.
 */
export interface FacilityPopoverProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The lot's label ("Feed mill"), which names the card and the dialog. */
	readonly label: string;
	/** The lot's `SpriteButton`, which opens the dialog. */
	readonly trigger: ReactElement;
	/** The dialog's open state, when `Game` shares it: a pen's "go to the mill" opens it (#1263). */
	readonly open?: OpenState;
}

/** How long a touch holds still before it shows the head (#1144, the lane's call). */
const longPressMs = 500;

/** The props of the map's `SpriteButton` the facility sets. */
interface FacilityButtonProps extends LotFocusProps {
	readonly onPress?: () => void;
	readonly motion?: "breathe";
}

export function FacilityPopover({ index, label, trigger, open }: FacilityPopoverProps) {
	const facility = useFarm(selectFacility(index));
	const { isOpen, onOpenChange: setIsOpen } = useOpenState(open);
	const hover = useHoverCard();
	const press = useLongPress();
	const cue = useLotCue();
	const lot = useRef<HTMLSpanElement>(null);
	if (facility === null) return trigger;

	const isWorking = facility.jobs.some((job) => job.status === "running");
	const handleOpen = () => {
		hover.close();
		setIsOpen(true);
	};
	const handlePress = () => {
		if (!press.wasLong()) handleOpen();
	};
	const lotButton = trigger as ReactElement<FacilityButtonProps>;
	const button = cloneElement(lotButton, {
		onPress: handlePress,
		...hover.followFocus(lotButton.props, isWorking),
		...(isWorking ? { motion: "breathe" as const } : {}),
	});
	return (
		<span
			ref={lot}
			className="relative block"
			{...press.handlers}
			// The map cancels the building's press as a drag starts (#1206): the card closes with it.
			onPointerCancelCapture={() => {
				press.handlers.onPointerCancelCapture();
				hover.close();
			}}
		>
			{isWorking && <WorkingBadge index={index} hover={hover} onPress={handlePress} />}
			{button}
			{hover.isShown && !isOpen && (
				<LotFloat anchor={lot} at="badge">
					<FacilityHover
						index={index}
						label={label}
						body="queue"
						onAdd={handleOpen}
						onDiscPress={handleOpen}
						isClosing={hover.isClosing}
						onPointerEnter={hover.keep}
						onPointerLeave={hover.leave}
					/>
				</LotFloat>
			)}
			{press.isShown && !isOpen && (
				<LotFloat anchor={lot} at="below">
					<FacilityHover index={index} label={label} />
				</LotFloat>
			)}
			<LotCue anchor={lot} cue={cue.cue} announcement={cue.announcement} />
			<FacilityDialog
				index={index}
				label={label}
				anchor={lot}
				isOpen={isOpen}
				onOpenChange={setIsOpen}
				onQueued={cue.queued}
				onRefused={cue.refused}
			/>
		</span>
	);
}

/**
 * The working building's badge (#1055): what the running job makes, ringed by its progress. Its own
 * leaf, as the only part of the lot that reads the clock (#1002, decision 3).
 */
function WorkingBadge({
	index,
	...badge
}: Pick<FacilityPopoverProps, "index"> & Pick<LotBadgeProps, "hover" | "onPress">) {
	const facility = useFarm(selectFacility(index));
	const now = useFarm((s) => s.now);
	const head = facility === null ? null : findHead(facility, index, now);
	if (head?.good === null || head === null) return null;

	return (
		<LotBadge kind="facility" index={index} good={head.good} progress={head.progress} {...badge} />
	);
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
				// A phone's sheet is a child here for React alone: a touch on its scrim is none on the building.
				// The building's badge is one too, and draws outside its box (`LotBadgePlace`).
				const target = event.target as Element;
				const isInside =
					event.currentTarget.contains(target) || target.closest("[data-facility-badge]") !== null;
				if (event.pointerType !== "touch" || !isInside) return;

				cancel();
				wasLong.current = false;
				origin.current = { x: event.clientX, y: event.clientY };
				timer.current = setTimeout(() => {
					timer.current = null;
					wasLong.current = true;
					setIsShown(true);
				}, longPressMs);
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
