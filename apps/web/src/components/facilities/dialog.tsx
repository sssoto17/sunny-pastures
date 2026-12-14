"use client";

import { currentContent, type Action, type AddOn, type Recipe } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { isSpriteId, Sprite } from "@/client/sprites";
import { listNeeds, selectFacility, selectStorage, type FarmStorage } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { Button, Dialog, Reason } from "@/components/ui";
import { capitalise, formatTimeLeft, nameGood, phraseRefusal } from "@/components/words";

import { FacilityAddOnSection } from "./addOns";
import { FacilityQueue } from "./queue";
import { FacilityTierSection, findTierStats } from "./tier";
import { findPanelLine } from "./view";

export interface FacilityDialogProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The dialog's title: the facility's name. */
	readonly label: string;
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * The facility's dialog: its recipes with what they need, take and make, a "Start" for each, the
 * queue, which only reads (the map's token collects, #1054), its tier with a "Buy" for the next
 * (#941), and its add-ons with a "Buy" each (#942). Whether a recipe can start, or the next tier or
 * an add-on be bought is asked of the shared sim by a dry run of the same action, so a disabled button shows the
 * sim's own refusal, phrased by `words/` (#1052), and the client never restates a rule (MUST-12).
 * Rejected: re-deriving the tier, add-on, queue and storage checks here, which would drift from
 * the sim.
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
	const content = currentContent.facilities[index];
	const recipes: Readonly<Record<string, Recipe>> = content?.recipes ?? {};
	if (facility === null || farm === null || storage === null || content === undefined) return null;

	const handleAct = (action: Action) => {
		act(action);
	};
	const tierAction: Action = { type: "buyTier", facility: index, tier: facility.tier + 1 };
	const tierBought = checkAction(farm, tierAction);
	const perMille = findTierStats(index, facility.tier)?.timePerMille ?? 1000;
	return (
		<>
			<h3 className="text-lg">Recipes</h3>
			<ul aria-label="Recipes" className="-mt-2 divide-y divide-edge">
				{/* Rows are ruled, not boxed: a well holding oatmeal buttons would hide them. */}
				{Object.entries(recipes).map(([id, recipe]) => {
					const action: Action = { type: "startJob", facility: index, recipe: id };
					const tried = checkAction(farm, action);
					return (
						<RecipeRow
							key={id}
							recipe={recipe}
							storage={storage}
							seconds={Math.floor((recipe.seconds * perMille) / 1000)}
							reason={tried.ok ? null : phraseRefusal(tried.refusal)}
							isReconnecting={isReconnecting}
							onStart={() => {
								handleAct(action);
							}}
						/>
					);
				})}
			</ul>
			<h3 className="text-lg">Queue</h3>
			{/* Finished jobs wait in a token over the facility on the map, which one tap collects
			    (#1054), so the queue only reads. */}
			<FacilityQueue facility={facility} index={index} now={now} />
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

interface RecipeRowProps {
	readonly recipe: Recipe;
	readonly storage: FarmStorage;
	/** The job's time at the facility's tier now, in whole seconds (D16). */
	readonly seconds: number;
	/** The sim's reason "Start" is off, or null when it works. */
	readonly reason: string | null;
	readonly isReconnecting: boolean;
	readonly onStart: () => void;
}

/** One recipe: inputs (have / need), duration, output, and "Start" with the reason it is off. */
function RecipeRow({ recipe, storage, seconds, reason, isReconnecting, onStart }: RecipeRowProps) {
	const output = nameGood(recipe.output.good, recipe.output.amount);
	const needs = listNeeds({ goods: recipe.inputs }, storage);
	return (
		<li className="grid items-start gap-x-3 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
			<div className="grid gap-1">
				<h4 className="text-base">{capitalise(output)}</h4>
				<ul aria-label={`${output} needs`} className="text-sm tabular-nums">
					{needs.map((need) => (
						<li key={need.good}>
							{capitalise(nameGood(need.good, need.amount))}: have {String(need.have)}, need{" "}
							{String(need.amount)}
						</li>
					))}
				</ul>
				<p className="flex flex-wrap gap-x-2 text-sm text-muted tabular-nums">
					<span>Takes {formatTimeLeft(seconds * 1000)}</span>
					<span aria-hidden="true">·</span>
					<span>
						Makes {String(recipe.output.amount)} {output}
					</span>
				</p>
			</div>
			{/* A choice among recipes, so oatmeal; the dialog's one red is Collect (One Red Rule). */}
			<Button isDisabled={reason !== null || isReconnecting} onPress={onStart}>
				Start {output}
			</Button>
			{reason !== null && <Reason>{reason}</Reason>}
		</li>
	);
}
