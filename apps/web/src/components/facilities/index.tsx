"use client";

import { cloneElement, useEffect, useRef, useState, type ReactElement } from "react";

import { selectFacility } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { GoodPicture, RingBadge } from "@/components/ui";

import { FacilityDialog } from "./dialog";
import { FacilityHover } from "./hover";
import { findHead } from "./view";

/**
 * A bought facility on the map (#1144, admin 14 Dec 2026, decided in #1055; ADR-0010, "a button for
 * a dialog"; MUST-03). A press opens its dialog. A desktop hover grows its card out of the working
 * badge, saying what the building is doing. While a job runs, the building breathes and its badge
 * shows what it makes, ringed by its progress. Pattern: a container component over the store's
 * selectors; the dialog's state lives here, so the hover closing doesn't close it. Rejected: the
 * popover with an "Open" button before the dialog (#1054), one tap more for every job.
 */
export interface FacilityPopoverProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The lot's label ("Feed mill"), which names the card and the dialog. */
	readonly label: string;
	/** The lot's `SpriteButton`, which opens the dialog. */
	readonly trigger: ReactElement;
}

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
	if (facility === null) return trigger;

	const isWorking = facility.jobs.some((job) => job.status === "running");
	const handleOpen = () => {
		hover.close();
		setIsOpen(true);
	};
	const button = cloneElement(trigger as ReactElement<FacilityButtonProps>, {
		onPress: handleOpen,
		onHoverChange: hover.change,
		...(isWorking ? { motion: "breathe" as const } : {}),
	});
	return (
		<span className="relative block">
			{isWorking && !hover.isShown && <WorkingBadge index={index} />}
			{button}
			{hover.isShown && !isOpen && (
				// The card's disc lands on the badge: 8 px in from the card's corner. The lot lets presses
				// through (#699); the card takes them.
				<span className="absolute bottom-full left-full z-20" style={hoverPlace}>
					<FacilityHover
						index={index}
						label={label}
						onPointerEnter={hover.keep}
						onPointerLeave={hover.leave}
					/>
				</span>
			)}
			<FacilityDialog index={index} label={label} isOpen={isOpen} onOpenChange={setIsOpen} />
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
