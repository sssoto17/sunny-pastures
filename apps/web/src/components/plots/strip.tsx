import { selectPlot } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { BubbleButton, Coin, GoodPicture, Reason } from "@/components/ui";

import { useField } from "./field";
import { listCropBubbles, type CropBubble } from "./view";

interface CropStripProps {
	readonly index: number;
	/** Closes the strip, after a tap plants. */
	readonly onClose: () => void;
}

/**
 * An empty plot's strip of crop bubbles (#1091, admin 14 Dec 2026): each crop's picture, seed price
 * and grow time, with no help text. A tap on a bubble plants the plot and closes the strip.
 * A locked crop shows its lock; a crop the farm can't afford is faded, with one reason line under
 * the bubbles.
 */
export function CropStrip({ index, onClose }: CropStripProps) {
	const { farm, isReconnecting } = useFarmPlay();
	const isOpen = useFarm((s) => selectPlot(index)(s)?.status === "empty");
	const field = useField();

	if (farm === null || !isOpen) return null;

	const bubbles = listCropBubbles(farm, index);
	const short = bubbles.find((bubble) => bubble.state === "short") ?? null;
	const handlePlant = (crop: string) => {
		if (field.plant(farm, index, crop) !== null) onClose();
	};

	return (
		<>
			<ul className="flex justify-center gap-1">
				{bubbles.map((bubble) => (
					<li key={bubble.crop}>
						{renderBubble(bubble, {
							isDisabled: isReconnecting || bubble.state === "short",
							onPress: () => {
								if (bubble.state !== "locked") handlePlant(bubble.crop);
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
	readonly onPress: () => void;
}

function renderBubble(bubble: CropBubble, options: BubbleOptions) {
	return (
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
}
