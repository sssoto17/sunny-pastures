"use client";

import { currentContent, type Action, type AddOn } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { isSpriteId, Sprite } from "@/client/sprites";
import { selectFacility, selectLevel, selectStorage } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { Dialog, GoodPicture, RecipeTile } from "@/components/ui";
import { capitalise, nameGood, phraseRefusal } from "@/components/words";

import { FacilityAddOnSection } from "./addOns";
import { FacilityQueue } from "./queue";
import { FacilityTierSection } from "./tier";
import { findPanelLine, listRecipeCards } from "./view";

export interface FacilityDialogProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The dialog's title: the facility's name. */
	readonly label: string;
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * The facility's panel, docked beside the map with no tabs (#1144, admin 14 Dec 2026, decided in
 * #1055): the queue, which only reads (the map's token collects, #1054), the recipes as tiles three
 * across with a press to start, its tier with a "Buy" for the next (#941), and its add-ons (#942).
 * Whether a recipe can start, or the next tier or an add-on be bought is asked of the shared sim by
 * a dry run of the same action, so a tile that can't start shows the sim's own refusal, phrased by
 * `words/` (#1052), and the client never restates a rule (MUST-12). Rejected: re-deriving the tier,
 * add-on, queue and storage checks here, which would drift from the sim; tabs for recipes, add-ons
 * and upgrade (#1055), which hid two of the three.
 */
export function FacilityDialog({ index, label, isOpen, onOpenChange }: FacilityDialogProps) {
	const facility = useFarm(selectFacility(index));
	const id = currentContent.facilities[index]?.id ?? "";
	return (
		<Dialog
			title={label}
			placement="dock"
			{...(isSpriteId(id) ? { picture: <Sprite id={id} alt="" /> } : {})}
			{...(facility === null ? {} : { subtitle: findPanelLine(index, facility.tier) })}
			isOpen={isOpen}
			onOpenChange={onOpenChange}
		>
			<FacilityBody index={index} />
		</Dialog>
	);
}

/** Mounted only while the dialog is open. */
function FacilityBody({ index }: Pick<FacilityDialogProps, "index">) {
	const facility = useFarm(selectFacility(index));
	const { farm, now, isReconnecting, act } = useFarmPlay();
	const storage = useFarm(selectStorage);
	const level = useFarm(selectLevel) ?? 1;
	if (facility === null || farm === null || storage === null) return null;

	const handleAct = (action: Action) => {
		act(action);
	};
	const tierAction: Action = { type: "buyTier", facility: index, tier: facility.tier + 1 };
	const tierBought = checkAction(farm, tierAction);
	return (
		<>
			{/* Finished jobs wait in a token over the facility on the map, which one tap collects
			    (#1054), so the queue only reads. */}
			<h3 className="text-lg">Queue</h3>
			<FacilityQueue facility={facility} index={index} now={now} />
			<h3 className="text-lg">Recipes</h3>
			{/* Three across, each row as tall as its tallest card, so the cards line up (#1055). */}
			<ul aria-label="Recipes" className="-mt-2 grid auto-rows-fr grid-cols-3 gap-2">
				{listRecipeCards(farm, storage, index, level).map((card) => (
					<li key={card.recipe}>
						<RecipeTile
							label={`Start ${nameGood(card.good, 2)}`}
							name={card.name}
							time={card.time}
							picture={<GoodPicture id={card.good} />}
							needs={card.needs.map((need) => ({
								id: need.good,
								label: `${capitalise(nameGood(need.good, need.amount))}: have ${String(need.have)}, need ${String(need.amount)}`,
								picture: <GoodPicture id={need.good} size="xs" />,
								have: need.have,
								amount: need.amount,
							}))}
							state={card.state}
							lock={card.lock}
							reason={card.reason}
							isLooped={card.isLooped}
							isDisabled={isReconnecting}
							onStart={() => {
								handleAct(card.action);
							}}
						/>
					</li>
				))}
			</ul>
			<FacilityTierSection
				index={index}
				tier={facility.tier}
				reason={tierBought.ok ? null : phraseRefusal(tierBought.refusal)}
				isReconnecting={isReconnecting}
				onBuy={() => {
					handleAct(tierAction);
				}}
			/>
			<FacilityAddOnSection
				owned={facility.addOns}
				findReason={(addOn) => {
					const tried = checkAction(farm, addOnAction(index, addOn));
					return tried.ok ? null : phraseRefusal(tried.refusal);
				}}
				isReconnecting={isReconnecting}
				onBuy={(addOn) => {
					handleAct(addOnAction(index, addOn));
				}}
			/>
		</>
	);
}

/** The `buyAddOn` the add-on section's dry run tries and its "Buy" sends, so the two never differ. */
function addOnAction(facility: number, addOn: AddOn): Action {
	return { type: "buyAddOn", facility, addOn };
}
