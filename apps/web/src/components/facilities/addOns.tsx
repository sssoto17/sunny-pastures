import { HandCoins, Repeat } from "lucide-react";

import type { AddOn } from "@sunny-pastures/sim";

import { AddOnTile } from "@/components/ui";

import type { AddOnIcon } from "./view";

/**
 * What each add-on does, in the glossary's words ("Loop", "Auto Collect"). Content holds only an
 * add-on's price and the Level row that unlocks it, so this is copy; every number stays content's
 * (MUST-12).
 */
const addOnEffects = {
	loop: "Starts the recipe you pick again whenever its inputs are in storage.",
	collector: "Moves finished goods from the facility into storage.",
} as const satisfies Record<AddOn, string>;

const addOnIcons = {
	loop: <Repeat aria-hidden size={32} />,
	collector: <HandCoins aria-hidden size={32} />,
} as const satisfies Record<AddOn, unknown>;

export interface FacilityAddOnSectionProps {
	/** The facility's add-ons within 3 Levels, from `listAddOns`. */
	readonly addOns: readonly AddOnIcon[];
	readonly isReconnecting: boolean;
	/** Sends `buyAddOn` for `addOn`: the action `listAddOns` dry-runs. */
	readonly onBuy: (addOn: AddOn) => void;
	/** Sends `setAddOn` for `addOn`. */
	readonly onSwitch: (addOn: AddOn, isOn: boolean) => void;
}

/**
 * The panel's add-ons (#942; #1144, decided in #1055; MUST-06.5, 06.6): a row of icons with no
 * heading under a hairline, centred a third of the row each, every one locked with the Level to
 * reach, to buy behind a confirm under it, or, bought, its own on/off switch; names live in the
 * tooltips (the prototype, admin 14 Dec 2026).
 * Pattern: a presentational component under the dialog's container, as the tier section (#941):
 * the view owns the dry run and the dialog the send, so the action it tests is the one it sends.
 */
export function FacilityAddOnSection({
	addOns,
	isReconnecting,
	onBuy,
	onSwitch,
}: FacilityAddOnSectionProps) {
	if (addOns.length === 0) return null;

	return (
		<section aria-label="Add-ons" className="border-t border-edge pt-4">
			<ul className="flex justify-center gap-3">
				{addOns.map(({ addOn, name, state, price, reason }) => (
					<li key={addOn} aria-label={name} className="grid min-w-0 basis-1/3 justify-items-center">
						<AddOnTile
							name={name}
							icon={addOnIcons[addOn]}
							state={state}
							price={price}
							does={addOnEffects[addOn]}
							reason={reason}
							isDisabled={isReconnecting}
							onBuy={() => {
								onBuy(addOn);
							}}
							onSwitch={(isOn) => {
								onSwitch(addOn, isOn);
							}}
						/>
					</li>
				))}
			</ul>
		</section>
	);
}
