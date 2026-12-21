"use client";

import { cloneElement, useRef, type ReactElement } from "react";

import { selectPen } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { LotFloat, useHoverCard } from "@/components/lotFloat";
import { useOpenState, type OpenState } from "@/components/ui";

import { PenBadge, PenHover } from "./badge";
import { Herd, type HerdStage } from "./herd";
import { PenDialog } from "./panel";
import { findFeedMaker } from "./view";

/**
 * A bought pen on the map (#1263, decided in #1056; ADR-0010; MUST-02): its animals and the feed
 * bubble over its trough, where feeding happens (`Herd`), the badge with the product on its way and
 * the desktop hover grown out of it, and the panel a press on the pen opens (`PenDialog`). Waiting
 * products wait in a token over the pen, which one tap collects (#1054). Pattern: a container
 * component over the store's selectors; the panel's open state is `Game`'s when it shares it, so
 * opening it can glide the map, as a facility's (#1144). Rejected: the status popover with its Feed
 * button (#862), which the map's feed bubble and the panel replace.
 */
export interface PenPopoverProps {
	/** The pen's index, in content order. */
	readonly index: number;
	/** The lot's label ("Chicken pen"), which names the popover. */
	readonly label: string;
	/** The lot's `Button`, which opens the popover. */
	readonly trigger: ReactElement;
	/** Where the map stands its animals and its feed bubble (#1263); null draws none. */
	readonly stage: HerdStage | null;
	/** Opens the panel of the facility with index `facility`, the one that makes the pen's feed. */
	readonly onGoTo: (facility: number) => void;
	/** The panel's open state, when `Game` shares it: opening it glides the pen into view (#1263). */
	readonly open?: OpenState;
}

/** The props of the map's `SpriteButton` the pen sets. */
interface PenButtonProps {
	readonly onPress?: () => void;
	readonly onHoverChange?: (isHovering: boolean) => void;
}

export function PenPopover({ index, label, trigger, stage, onGoTo, open }: PenPopoverProps) {
	const pen = useFarm(selectPen(index));
	const { isOpen, onOpenChange } = useOpenState(open);
	const hover = useHoverCard();
	const lot = useRef<HTMLSpanElement>(null);
	const isFeeding = useRef(false);
	if (pen === null) return trigger;

	const handleOpen = () => {
		hover.close();
		onOpenChange(true);
	};
	const handleGoTo = () => {
		const maker = findFeedMaker(index);
		if (maker === null) return;

		onOpenChange(false);
		onGoTo(maker);
	};
	// No card opens while the map is dragged (#1206) or a feed is carried (#1263). The map's own
	// hover still runs: it lights the pen's parts (#1291).
	const lotButton = trigger as ReactElement<PenButtonProps>;
	const button = cloneElement(lotButton, {
		onPress: handleOpen,
		onHoverChange: (isHovering: boolean) => {
			lotButton.props.onHoverChange?.(isHovering);
			const isDragging = (lot.current?.closest("[data-dragging]") ?? null) !== null;
			if (!isHovering || !(isDragging || isFeeding.current)) hover.change(isHovering);
		},
	});
	return (
		// The pen's parts and animals: a feed held over them feeds the pen (#1263).
		<div data-pen={index} className="contents">
			<span ref={lot} className="relative block">
				{!hover.isShown && <PenBadge index={index} onPress={handleOpen} />}
				{button}
				{hover.isShown && !isOpen && (
					<LotFloat anchor={lot} at="badge">
						<PenHover
							index={index}
							label={label}
							isClosing={hover.isClosing}
							onPointerEnter={hover.keep}
							onPointerLeave={hover.leave}
						/>
					</LotFloat>
				)}
			</span>
			{stage !== null && (
				<Herd
					index={index}
					stage={stage}
					onOpen={handleOpen}
					onGoToMill={handleGoTo}
					// A drag closes the card: it would sit over the animals being fed (admin, 20 Dec).
					onDragChange={(isDragging) => {
						isFeeding.current = isDragging;
						if (isDragging) hover.close();
					}}
				/>
			)}
			<PenDialog
				index={index}
				label={label}
				anchor={lot}
				isOpen={isOpen}
				onOpenChange={onOpenChange}
				onGoTo={handleGoTo}
			/>
		</div>
	);
}
