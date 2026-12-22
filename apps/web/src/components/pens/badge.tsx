import { currentContent } from "@sunny-pastures/sim";

import { selectPen } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { GoodPicture, HoverCard, RingBadge } from "@/components/ui";

import { findPenHead } from "./view";

interface PenBadgeProps {
	/** The pen's index, in content order. */
	readonly index: number;
}

interface PenBadgeOwnProps extends PenBadgeProps {
	/** Opens the pen's panel, as a press on the pen does (#1263). */
	readonly onPress: () => void;
}

/**
 * The pen's badge over its top right (#1263, decided in #1056, as a facility's #1055): the product
 * on its way, ringed by the soonest animal's progress; no badge while none is on its way. Its own
 * leaf, as the only part of the lot that reads the clock (#1002, decision 3). A press on it opens
 * the panel; it is no button of its own, since the pen's button already opens it by keyboard.
 */
export function PenBadge({ index, onPress }: PenBadgeOwnProps) {
	const pen = useFarm(selectPen(index));
	const now = useFarm((s) => s.now);
	const head = pen === null ? null : findPenHead(pen, index, now);
	if (head?.good === null || head === null) return null;

	return (
		<span
			data-pen-badge
			data-takes-press=""
			className="absolute right-0 bottom-full z-10 translate-x-1/4 cursor-pointer"
			// The map's lot box takes no presses (#1207); the badge does.
			style={{ pointerEvents: "auto" }}
			onClick={onPress}
		>
			<RingBadge picture={<GoodPicture id={head.good} size="xs" />} progress={head.progress} />
		</span>
	);
}

interface PenHoverProps extends PenBadgeProps {
	/** The lot's label ("Chicken pen"), the card's name and title. */
	readonly label: string;
	/** Shrinking back into the badge before it goes (#1173). */
	readonly isClosing: boolean;
	readonly onPointerEnter: () => void;
	readonly onPointerLeave: () => void;
}

/**
 * What the pen is doing, grown out of its badge on a desktop hover (#1263, decided in #1056): the
 * egg in its ring, the name and "Laying · next in 1 min 20 s"; with none on its way, the pen in
 * small and "No eggs on the way". No queue: the animals on the map are the pen's queue. Pattern: a
 * clock leaf over the pen's `view.ts`; the look is the `HoverCard` atom.
 */
export function PenHover({ index, label, ...card }: PenHoverProps) {
	const pen = useFarm(selectPen(index));
	const now = useFarm((s) => s.now);
	if (pen === null) return null;

	const head = findPenHead(pen, index, now);
	const picture = head.good ?? currentContent.pens[index]?.id ?? "";
	return (
		<HoverCard
			label={label}
			title={label}
			line={head.line}
			disc={<RingBadge picture={<GoodPicture id={picture} size="xs" />} progress={head.progress} />}
			{...card}
		/>
	);
}
