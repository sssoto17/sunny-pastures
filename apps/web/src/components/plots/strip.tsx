import { useEffect, useState, type PointerEvent } from "react";

import { selectPlot } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { BubbleButton, Coin, GoodPicture, Reason, Tooltip } from "@/components/ui";

import { useField } from "./field";
import { isEmpty, startSweep, stopAtField } from "./sweep";
import { listCropBubbles, type CropBubble } from "./view";

/** On touch, a tap on a locked crop shows its tooltip for this long (#1091). */
const tooltipMs = 2000;

interface CropStripProps {
	readonly index: number;
	/** Closes the strip: after a tap plants, or as a drag starts. */
	readonly onClose: () => void;
}

/**
 * An empty plot's strip of crop bubbles (#1091, admin 14 Dec 2026): each crop's picture, seed price
 * and grow time, with no help text. A tap on a bubble plants the plot and closes the strip; a drag
 * from a bubble plants every empty plot it passes, the strip getting out of the way as it starts.
 * A locked crop shows its lock and, on hover or a tap, "Reach Level N to unlock"; a crop the farm
 * can't afford is faded, with one reason line under the bubbles.
 */
export function CropStrip({ index, onClose }: CropStripProps) {
	const { farm, isReconnecting } = useFarmPlay();
	const isOpen = useFarm((s) => selectPlot(index)(s)?.status === "empty");
	const field = useField();
	// The locked crop whose tooltip shows, and each tap's count, which times it out.
	const [shown, setShown] = useState<string | null>(null);
	const [taps, setTaps] = useState(0);

	useEffect(() => {
		if (taps === 0) return;

		const timer = setTimeout(() => {
			setShown(null);
		}, tooltipMs);
		return () => {
			clearTimeout(timer);
		};
	}, [taps]);

	if (farm === null || !isOpen) return null;

	const bubbles = listCropBubbles(farm, index);
	const short = bubbles.find((bubble) => bubble.state === "short") ?? null;
	const handlePlant = (crop: string) => {
		if (field.plant(farm, index, crop) !== null) onClose();
	};
	const handleDrag = (bubble: CropBubble) => (event: PointerEvent<HTMLElement>) => {
		if (bubble.state !== "open" || isReconnecting) return;

		// The crop's picture follows the drag, and says so once it stops planting (#1158).
		const { carry } = field;
		startSweep(event, {
			farm,
			isTarget: isEmpty,
			step: (state, plot) => {
				const next = field.plant(state, plot, bubble.crop);
				if (next === null) carry.refuse();
				return next;
			},
			first: index,
			onStart: (at) => {
				onClose();
				carry.start(bubble.crop, at);
				field.onDragChange(true);
			},
			onMove: carry.move,
			onEnd: () => {
				carry.end();
				field.onDragChange(false);
			},
		});
	};

	return (
		<>
			<ul className="flex justify-center gap-1">
				{bubbles.map((bubble) => (
					// A drag from a bubble plants across the field, so the page mustn't scroll under it.
					<li
						key={bubble.crop}
						className="touch-none"
						onPointerDownCapture={handleDrag(bubble)}
						onPointerDown={stopAtField}
					>
						{renderBubble(bubble, {
							isDisabled: isReconnecting || bubble.state === "short",
							isTooltipOpen: shown === bubble.crop,
							onTooltipChange: (isOpen) => {
								setShown(isOpen ? bubble.crop : null);
							},
							onPress: () => {
								if (bubble.state !== "locked") {
									handlePlant(bubble.crop);
									return;
								}
								setShown(bubble.crop);
								setTaps((count) => count + 1);
							},
						})}
					</li>
				))}
			</ul>
			{short !== null && <Reason>{short.reason}</Reason>}
		</>
	);
}

interface BubbleOptions {
	readonly isDisabled: boolean;
	readonly isTooltipOpen: boolean;
	readonly onTooltipChange: (isOpen: boolean) => void;
	readonly onPress: () => void;
}

function renderBubble(bubble: CropBubble, options: BubbleOptions) {
	const button = (
		<BubbleButton
			label={bubble.label}
			picture={<GoodPicture id={bubble.crop} size="sm" />}
			lines={[
				<>
					<Coin size="sm" />
					{bubble.price}
				</>,
				bubble.time,
			]}
			state={bubble.state}
			isDisabled={options.isDisabled}
			onPress={options.onPress}
		/>
	);
	if (bubble.state !== "locked" || bubble.reason === null) return button;

	return (
		<Tooltip trigger={button} isOpen={options.isTooltipOpen} onOpenChange={options.onTooltipChange}>
			{bubble.reason}
		</Tooltip>
	);
}
