import { useEffect, useState, type ReactNode, type RefObject } from "react";

import { currentContent, troughCapacityOf, type PenUpgrade } from "@sunny-pastures/sim";

import { selectPen } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { dropIn, GoodPicture, LeafBurst, type ScreenPoint } from "@/components/ui";
import { phrasePenUpgraded } from "@/components/words";

import type { HerdStage } from "./herd";
import { findAnimalSprite } from "./view";

interface Moment {
	readonly key: number;
	readonly upgrade: PenUpgrade;
	readonly at: ScreenPoint;
	/** The new animal's spot; null for a trough. */
	readonly spot: number | null;
}

export interface UpgradeShow {
	/** Plays `upgrade`'s moment, called as it is bought. */
	readonly show: (upgrade: PenUpgrade) => void;
	readonly overlay: ReactNode;
}

/**
 * The moment a pen's upgrade is bought (#1527), on the map, which the panel leaves in view: the new
 * animal drops into the pen, or the map drops the trough's new sack or hay (`Scenery`), and leaves
 * and what was gained burst from where it lands. Pattern: a hook the pen's panel calls, as
 * `useFeeding` is for its feed; the press starts it, never the farm's change, so a farm that loads
 * or catches up plays none. `lot` is the box the stage's points are in.
 */
export function useUpgradeShow(
	index: number,
	stage: HerdStage | null,
	lot: RefObject<HTMLElement | null>,
): UpgradeShow {
	const pen = useFarm(selectPen(index));
	const [moment, setMoment] = useState<Moment | null>(null);
	const show = (upgrade: PenUpgrade) => {
		const spot = upgrade === "animals" ? (pen?.animals.length ?? 0) : null;
		const start = spot === null ? null : stage?.animals[spot]?.route.legs[0];
		const at = findOnScreen(lot.current, start ?? stage?.trough ?? null);
		if (at !== null) setMoment((last) => ({ key: (last?.key ?? 0) + 1, upgrade, at, spot }));
	};
	const rule = currentContent.pens[index];
	const overlay =
		moment === null || pen === null || rule === undefined ? null : (
			<UpgradeMoment
				key={moment.key}
				pen={index}
				spot={moment.spot}
				at={moment.at}
				picture={moment.upgrade === "animals" ? findAnimalSprite(index) : rule.feed}
				words={phrasePenUpgraded(rule.id, moment.upgrade, troughCapacityOf(pen, rule))}
				onDone={() => {
					setMoment(null);
				}}
			/>
		);
	return { show, overlay };
}

interface UpgradeMomentProps {
	readonly pen: number;
	readonly spot: number | null;
	readonly at: ScreenPoint;
	readonly picture: string;
	readonly words: string;
	readonly onDone: () => void;
}

/** One moment, mounted as the new animal is, so its effect finds it on the map. */
function UpgradeMoment({ pen, spot, at, picture, words, onDone }: UpgradeMomentProps) {
	useEffect(() => {
		if (spot === null) return;

		const animal = `[data-pen="${String(pen)}"] [data-spot="${String(spot)}"] [data-animal-picture]`;
		const drawn = document.querySelector<HTMLElement>(animal);
		if (drawn !== null) dropIn(drawn);
	}, [pen, spot]);
	return (
		<LeafBurst at={at} icon={<GoodPicture id={picture} size="xs" />} onDone={onDone}>
			{words}
		</LeafBurst>
	);
}

/** Where a point of the lot's box is on the screen, at the map's zoom; null before it is laid out. */
function findOnScreen(lot: HTMLElement | null, point: ScreenPoint | null): ScreenPoint | null {
	if (lot === null || point === null) return null;

	const { left, top, width } = lot.getBoundingClientRect();
	const zoom = lot.offsetWidth === 0 ? 1 : width / lot.offsetWidth;
	return { x: left + point.x * zoom, y: top + point.y * zoom };
}
