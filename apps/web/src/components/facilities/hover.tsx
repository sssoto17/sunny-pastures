import { currentContent } from "@sunny-pastures/sim";

import { selectFacility } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { GoodPicture, HoverCard, RingBadge, SlotDisc } from "@/components/ui";

import { findHead, listSlots } from "./view";

export interface FacilityHoverProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The lot's label ("Bakery"), the card's name and title. */
	readonly label: string;
	/** Left out, the card is its head alone: the phone's popover (#1055, round 15). */
	readonly body?: "queue";
	/** A free slot's "+": opens the panel. */
	readonly onAdd?: () => void;
	readonly onPointerEnter?: () => void;
	readonly onPointerLeave?: () => void;
}

/**
 * What the building is doing, grown out of its badge (#1144, admin 14 Dec 2026, decided in #1055):
 * a head with the ringed disc, the name and "Making bread · 2 min", "Goods ready to collect" or
 * "Idle". On a desktop hover the queue follows, lined up under the name, a "+" in each free slot
 * opening the panel. On a phone it is the head alone. Pattern: a container over the store's slices
 * and the facility's `view.ts`; the looks are the `HoverCard`, `SlotDisc` and `RingBadge` atoms. A clock leaf, so only
 * it redraws each second (#1002, decision 3).
 */
export function FacilityHover({ index, label, body, onAdd, ...handlers }: FacilityHoverProps) {
	const facility = useFarm(selectFacility(index));
	const now = useFarm((s) => s.now);
	if (facility === null) return null;

	const head = findHead(facility, index, now);
	// An idle building's disc holds its own picture, unringed.
	const picture = head.good ?? currentContent.facilities[index]?.id ?? "";
	return (
		<HoverCard
			label={label}
			title={label}
			line={head.line}
			disc={<RingBadge picture={<GoodPicture id={picture} size="xs" />} progress={head.progress} />}
			{...handlers}
		>
			{body === "queue" && <Queue index={index} {...(onAdd === undefined ? {} : { onAdd })} />}
		</HoverCard>
	);
}

/** The queue's discs, one per slot at the facility's tier now. */
function Queue({ index, onAdd }: Pick<FacilityHoverProps, "index" | "onAdd">) {
	const facility = useFarm(selectFacility(index));
	const now = useFarm((s) => s.now);
	if (facility === null) return null;

	return (
		<ol aria-label="Queue" className="flex gap-3">
			{listSlots(facility, index, now).map((slot, at) => (
				<li key={at}>
					<SlotDisc
						label={slot.state === "free" ? "Free slot: add a recipe" : slot.label}
						state={slot.state}
						progress={slot.progress}
						{...(slot.good === null ? {} : { picture: <GoodPicture id={slot.good} size="xs" /> })}
						{...(onAdd === undefined ? {} : { onAdd })}
					/>
				</li>
			))}
		</ol>
	);
}
