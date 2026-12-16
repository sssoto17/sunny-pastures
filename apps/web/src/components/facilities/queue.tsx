import { selectStorage } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { GoodPicture, LoopPill, SlotDisc } from "@/components/ui";
import { capitalise, nameGood } from "@/components/words";

import { findLoopCard, listSlots } from "./view";

export interface FacilityQueueProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** A free slot's "+": shows the recipes. */
	readonly onAdd?: () => void;
	/** The Loop card's "Change": shows the recipes to pick another (the panel's). */
	readonly onChange?: () => void;
	/**
	 * Where it stands (#1203, as the prototype has it): the hover's discs line up with the name, its
	 * 56 px slots pulled back by their 4 px inset, 12 px apart; the panel's are 10 px apart.
	 * @default "panel"
	 */
	readonly place?: "hover" | "panel";
}

/**
 * The queue's discs, in the order the jobs started, or the Loop's card in their place while the
 * Loop is on (#1144, decided in #1055): the hover's body and the panel's first row, each disc with
 * its word under it in both (#1203). It only reads, but for a free slot's "+": a finished job's
 * goods wait in the map's token, which one tap collects (#1054). A clock leaf over the predicted
 * farm, so a start shows at once.
 */
export function FacilityQueue({ index, onAdd, onChange, place = "panel" }: FacilityQueueProps) {
	const { farm, now } = useFarmPlay();
	const storage = useFarm(selectStorage);
	const facility = farm?.facilities[index] ?? null;
	if (farm === null || storage === null || facility === null) return null;

	const loop = findLoopCard(farm, storage, index);
	if (loop !== null) {
		return (
			<LoopPill
				label={`${loop.name}, looped${loop.isStopped ? ", stopped" : ""}`}
				picture={<GoodPicture id={loop.good} size="xs" />}
				isStopped={loop.isStopped}
				{...(onChange === undefined ? {} : { onChange })}
				needs={loop.needs.map((need) => ({
					id: need.good,
					label: `${capitalise(nameGood(need.good, 2))}: ${String(need.have)} of ${String(need.amount)}`,
					picture: <GoodPicture id={need.good} size="xs" />,
					have: need.have,
					amount: need.amount,
				}))}
			/>
		);
	}

	return (
		<ol aria-label="Queue" className={place === "hover" ? "-ml-1 flex gap-3" : "flex gap-2.5"}>
			{listSlots(facility, index, now).map((slot, at) => (
				<li key={at}>
					<SlotDisc
						label={slot.state === "free" ? "Free slot: add a recipe" : slot.label}
						state={slot.state}
						progress={slot.progress}
						{...(slot.good === null ? {} : { picture: <GoodPicture id={slot.good} size="xs" /> })}
						{...(onAdd === undefined ? {} : { onAdd })}
						caption={slot.caption}
					/>
				</li>
			))}
		</ol>
	);
}
