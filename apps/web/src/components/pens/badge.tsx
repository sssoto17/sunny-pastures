import { currentContent } from "@sunny-pastures/sim";

import { findTroughArt } from "@/client/sprites";
import { selectPen } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { LotBadge, type LotBadgeProps } from "@/components/lotFloat";
import { GoodPicture, HoverCard, RingBadge, SupplyPill } from "@/components/ui";
import { phraseStoredFeed } from "@/components/words";

import { findAnimalSprite, findPenHead, findStoredFeed } from "./view";

interface PenBadgeProps {
	/** The pen's index, in content order. */
	readonly index: number;
}

type PenBadgeOwnProps = PenBadgeProps & Pick<LotBadgeProps, "hover" | "onPress">;

/**
 * The pen's badge over its top right (#1263, decided in #1056, as a facility's #1055): the product
 * on its way, ringed by the soonest animal's progress; no badge while none is on its way. Its own
 * leaf, as the only part of the lot that reads the clock (#1002, decision 3).
 */
export function PenBadge({ index, ...badge }: PenBadgeOwnProps) {
	const pen = useFarm(selectPen(index));
	const now = useFarm((s) => s.now);
	const head = pen === null ? null : findPenHead(pen, index, now);
	if (head?.good === null || head === null) return null;

	return <LotBadge kind="pen" index={index} good={head.good} progress={head.progress} {...badge} />;
}

interface PenHoverProps extends PenBadgeProps {
	/** The lot's label ("Chicken pen"), the card's name and title. */
	readonly label: string;
	/** Shrinking back into the badge before it goes (#1173). */
	readonly isClosing: boolean;
	/** A press on the disc, which covers the badge: opens the panel, as the badge does (#1369). */
	readonly onDiscPress: () => void;
	readonly onPointerEnter: () => void;
	readonly onPointerLeave: () => void;
}

/**
 * What the pen is doing, grown out of its badge on a desktop hover of it (#1263, #1369; #1056): the
 * egg in its ring, the name and "Laying · next in 1 min 20 s"; with none on its way, its animal
 * and "No eggs on the way". Under it, what a larger trough stores, in the pill a facility's Loop
 * uses (#1558). No queue: the animals on the map are the pen's queue. Pattern: a clock leaf over the
 * pen's `view.ts`; the looks are the `HoverCard` and `SupplyPill` atoms.
 */
export function PenHover({ index, label, ...card }: PenHoverProps) {
	const pen = useFarm(selectPen(index));
	const now = useFarm((s) => s.now);
	if (pen === null) return null;

	const head = findPenHead(pen, index, now);
	const stored = findStoredFeed(pen, index);
	const rule = currentContent.pens[index];
	const trough = findTroughArt();
	const picture = head.good ?? findAnimalSprite(index);
	return (
		<HoverCard
			label={label}
			title={label}
			line={head.line}
			disc={<RingBadge picture={<GoodPicture id={picture} size="xs" />} progress={head.progress} />}
			{...card}
		>
			{/* `undefined`, not `false`: the card draws a body for anything else. */}
			{stored === null || rule === undefined ? undefined : (
				<SupplyPill
					label={phraseStoredFeed(rule.id, stored)}
					picture={
						trough === null ? (
							<GoodPicture id={rule.feed} size="xs" />
						) : (
							<img src={trough} alt="" className="size-8 object-contain" />
						)
					}
					good={<GoodPicture id={rule.feed} size="xs" />}
					have={stored.portions}
					capacity={stored.capacity}
				/>
			)}
		</HoverCard>
	);
}
