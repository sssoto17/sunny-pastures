"use client";

import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import {
	createSim,
	currentContent,
	type Action,
	type AddOn,
	type Recipe,
} from "@sunny-pastures/sim";

import {
	selectFacility,
	selectIsReconnecting,
	selectStorage,
	type FarmStorage,
	type FarmStore,
} from "@/client/store";
import { Button, Dialog } from "@/components/ui";

import { formatTimeLeft, listNeeds, nameGood } from "../orderBoard";
import { FacilityAddOnSection } from "./addOns";
import { FacilityQueue } from "./queue";
import { FacilityTierSection, findTierStats } from "./tier";

// The client's rules are `currentContent` (the store's `rulesVersion`), so the dry runs use them too.
const sim = createSim(currentContent);

export interface FacilityDialogProps {
	readonly store: StoreApi<FarmStore>;
	/** The facility's index, in content order. */
	readonly index: number;
	/** The dialog's title: the facility's name. */
	readonly label: string;
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * The facility's dialog: its recipes with what they need, take and make, a "Start" for each, the
 * queue with "Collect", its tier with a "Buy" for the next (#941), and its add-ons with a "Buy" each
 * (#942). Whether a recipe can start, the oldest job be collected, or the next tier or an add-on be
 * bought is asked of the shared sim by a dry run of the same action, so a disabled button shows the
 * sim's own sentence and the client never restates a rule (MUST-12). Rejected: re-deriving the
 * tier, add-on, queue and storage checks here, which would drift from the sim.
 */
export function FacilityDialog({ store, index, label, isOpen, onOpenChange }: FacilityDialogProps) {
	return (
		<Dialog title={label} isOpen={isOpen} onOpenChange={onOpenChange}>
			<FacilityBody store={store} index={index} />
		</Dialog>
	);
}

/** Mounted only while the dialog is open. */
function FacilityBody({ store, index }: Pick<FacilityDialogProps, "store" | "index">) {
	const facility = useStore(store, selectFacility(index));
	const farm = useStore(store, (s) => s.predicted);
	const storage = useStore(store, selectStorage);
	const now = useStore(store, (s) => s.now);
	const isReconnecting = useStore(store, selectIsReconnecting);
	const content = currentContent.facilities[index];
	const recipes: Readonly<Record<string, Recipe>> = content?.recipes ?? {};
	if (facility === null || farm === null || storage === null || content === undefined) return null;

	const handleAct = (action: Action) => {
		store.getState().act(action);
	};
	const collected = sim.apply(farm, { type: "collect", facility: index }, farm.time);
	const tierAction: Action = { type: "buyTier", facility: index, tier: facility.tier + 1 };
	const tierBought = sim.apply(farm, tierAction, farm.time);
	const perMille = findTierStats(index, facility.tier)?.timePerMille ?? 1000;
	return (
		<>
			<h3 className="text-lg">Recipes</h3>
			<ul aria-label="Recipes" className="-mt-2 divide-y divide-edge">
				{/* Rows are ruled, not boxed: a well holding oatmeal buttons would hide them. */}
				{Object.entries(recipes).map(([id, recipe]) => {
					const action: Action = { type: "startJob", facility: index, recipe: id };
					const tried = sim.apply(farm, action, farm.time);
					return (
						<RecipeRow
							key={id}
							recipe={recipe}
							storage={storage}
							seconds={Math.floor((recipe.seconds * perMille) / 1000)}
							reason={tried.ok ? null : tried.reason}
							isReconnecting={isReconnecting}
							onStart={() => {
								handleAct(action);
							}}
						/>
					);
				})}
			</ul>
			<h3 className="text-lg">Queue</h3>
			<FacilityQueue
				facility={facility}
				index={index}
				now={now}
				onCollect={handleAct}
				isReconnecting={isReconnecting}
				collectReason={collected.ok ? null : collected.reason}
			/>
			<FacilityTierSection
				index={index}
				tier={facility.tier}
				reason={tierBought.ok ? null : tierBought.reason}
				isReconnecting={isReconnecting}
				onBuy={() => {
					handleAct(tierAction);
				}}
			/>
			<FacilityAddOnSection
				owned={facility.addOns}
				findReason={(addOn) => {
					const tried = sim.apply(farm, addOnAction(index, addOn), farm.time);
					return tried.ok ? null : tried.reason;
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
					<span>Takes {formatTimeLeft(seconds * 1000, 0)}</span>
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
			{reason !== null && <p className="text-sm text-muted sm:col-span-2">{reason}</p>}
		</li>
	);
}

function capitalise(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
