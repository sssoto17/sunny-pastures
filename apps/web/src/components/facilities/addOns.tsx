import { useId } from "react";

import { currentContent, type AddOn } from "@sunny-pastures/sim";

import { findUnlockLevel } from "@/client/unlocks";
import { Badge, Button, Coin } from "@/components/ui";
import { nameAddOn } from "@/components/words";

/**
 * What each add-on does, in the glossary's words ("Loop", "Collector"). Content holds only an
 * add-on's price and the Level row that unlocks it, so this is copy; every number stays content's
 * (MUST-12).
 */
const addOnEffects = {
	loop: "Starts the facility's last recipe again whenever its inputs are in storage.",
	collector: "Moves finished goods from the facility into storage.",
} as const satisfies Record<AddOn, string>;

export interface FacilityAddOnSectionProps {
	/** Which add-ons the facility has, from its `OwnedFacility`. */
	readonly owned: Readonly<Record<AddOn, boolean>>;
	/** The sim's reason buying `addOn` is refused, or null when it works: the dialog's dry run. */
	readonly findReason: (addOn: AddOn) => string | null;
	readonly isReconnecting: boolean;
	/** Sends `buyAddOn` for `addOn`: the action the dialog dry-runs for `findReason`. */
	readonly onBuy: (addOn: AddOn) => void;
}

/**
 * The dialog's add-on section (#942; MUST-06.5, 06.6): each add-on content lists, with its cost, the
 * Level that unlocks it, what it does and a "Buy" that sends `buyAddOn`, or "Owned" once bought.
 * Pattern: a presentational component under the dialog's container, as the tier section (#941):
 * the dialog owns the dry run and the send, so the action it tests is the one it sends.
 */
export function FacilityAddOnSection({
	owned,
	findReason,
	isReconnecting,
	onBuy,
}: FacilityAddOnSectionProps) {
	const headingId = useId();
	const addOns = Object.keys(currentContent.addOns).filter(isAddOn);
	return (
		<section aria-labelledby={headingId} className="grid gap-2">
			<h3 id={headingId} className="text-lg">
				Add-ons
			</h3>
			<ul aria-label="Add-ons" className="-mt-2 divide-y divide-edge">
				{addOns.map((addOn) => (
					<AddOnRow
						key={addOn}
						addOn={addOn}
						isOwned={owned[addOn]}
						reason={owned[addOn] ? null : findReason(addOn)}
						isReconnecting={isReconnecting}
						onBuy={() => {
							onBuy(addOn);
						}}
					/>
				))}
			</ul>
		</section>
	);
}

interface AddOnRowProps {
	readonly addOn: AddOn;
	readonly isOwned: boolean;
	/** The sim's reason "Buy" is off, or null when it works. */
	readonly reason: string | null;
	readonly isReconnecting: boolean;
	readonly onBuy: () => void;
}

/** One add-on: name, cost and Level, what it does, and "Buy" with the reason it is off, or "Owned". */
function AddOnRow({ addOn, isOwned, reason, isReconnecting, onBuy }: AddOnRowProps) {
	const nameId = useId();
	const name = nameAddOn(addOn);
	const { price } = currentContent.addOns[addOn];
	const level = findUnlockLevel((row) => row.addOns.includes(addOn));
	return (
		<li
			aria-labelledby={nameId}
			className="grid items-start gap-x-3 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
		>
			<div className="grid gap-1">
				<h4 id={nameId} className="text-base">
					{name}
				</h4>
				<p className="text-sm">{addOnEffects[addOn]}</p>
				<p className="text-sm text-muted tabular-nums">
					Costs <Coin size="sm" /> {price.toLocaleString("en")} coins
					{level === null ? "." : ` and unlocks at Level ${String(level)}.`}
				</p>
			</div>
			{isOwned ? (
				<Badge tone="success">Owned</Badge>
			) : (
				// An upgrade, not the one next action, so oatmeal (One Red Rule, DESIGN.md).
				<Button isDisabled={reason !== null || isReconnecting} onPress={onBuy}>
					Buy the {name}
				</Button>
			)}
			{reason !== null && <p className="text-sm text-muted sm:col-span-2">{reason}</p>}
		</li>
	);
}

function isAddOn(id: string): id is AddOn {
	return Object.hasOwn(addOnEffects, id);
}
