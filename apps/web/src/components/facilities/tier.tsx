import { useId } from "react";

import { currentContent, type Action, type LevelRow, type Recipe } from "@sunny-pastures/sim";

import { Button } from "@/components/ui";

import { nameGood } from "../orderBoard";

/** A facility's queue slots and job time at one tier, as content sets them (MUST-03.5, 06.2). */
export interface TierStats {
	readonly slots: number;
	/** A job's time per mille of the recipe's `seconds` (D16); 1000 at tier 1. */
	readonly timePerMille: number;
}

/**
 * The stats of facility `index` at `tier`, read from content: tier 1 comes with the facility, each
 * later tier is a row of its `tiers` (MUST-06.2). Null for a tier content doesn't have.
 */
export function findTierStats(index: number, tier: number): TierStats | null {
	const content = currentContent.facilities[index];
	if (content === undefined) return null;

	if (tier === 1) return { slots: content.slots, timePerMille: 1000 };

	return content.tiers[tier - 2] ?? null;
}

export interface FacilityTierProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The facility's tier now, from 1. */
	readonly tier: number;
	/** The sim's reason buying the next tier is refused, or null when it works. */
	readonly reason: string | null;
	readonly isReconnecting: boolean;
	readonly onBuy: (action: Action) => void;
}

/**
 * The dialog's tier section (#941; MUST-06.2): the tier now and, below the highest, the next tier's
 * cost, the Level that unlocks it, what it changes and a "Buy" that sends `buyTier`. Every number is
 * read from content and the reason "Buy" is off is the sim's own dry run, passed in (MUST-12).
 */
export function FacilityTier({ index, tier, reason, isReconnecting, onBuy }: FacilityTierProps) {
	const headingId = useId();
	const content = currentContent.facilities[index];
	const now = findTierStats(index, tier);
	if (content === undefined || now === null) return null;

	const highest = content.tiers.length + 1;
	const next = tier + 1;
	// Tier 2's row is the first: undefined at the highest tier.
	const nextRow = content.tiers[tier - 1];
	const level = findTierLevel(content.id, next);
	const { recipes }: { recipes: Readonly<Record<string, Recipe>> } = content;
	const unlocked = Object.values(recipes)
		.filter((recipe) => recipe.tier === next)
		.map((recipe) => nameGood(recipe.output.good, recipe.output.amount));
	return (
		<section aria-labelledby={headingId} className="grid gap-2">
			<h3 id={headingId} className="text-lg">
				Tier
			</h3>
			<p className="font-bold tabular-nums">
				Tier {String(tier)} of {String(highest)}
			</p>
			{nextRow === undefined ? (
				<p className="text-sm text-muted">This is the highest tier.</p>
			) : (
				<>
					<p className="text-sm tabular-nums">
						Tier {String(next)} costs {nextRow.price.toLocaleString("en")} coins
						{level === null ? "." : ` and unlocks at Level ${String(level)}.`}
					</p>
					<ul aria-label={`Tier ${String(next)} changes`} className="text-sm tabular-nums">
						<li>{describeSlots(now.slots, nextRow.slots)}</li>
						<li>Jobs take {describeTimeSaved(now.timePerMille, nextRow.timePerMille)} less time</li>
						{unlocked.length > 0 && <li>Unlocks {listFormat.format(unlocked)}</li>}
					</ul>
					{/* An upgrade, not the dialog's next action, so oatmeal; Collect keeps the red. */}
					<Button
						isDisabled={reason !== null || isReconnecting}
						onPress={() => {
							onBuy({ type: "buyTier", facility: index, tier: next });
						}}
					>
						Buy tier {String(next)}
					</Button>
					{reason !== null && <p className="text-sm text-muted">{reason}</p>}
				</>
			)}
		</section>
	);
}

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

/** The Level whose row of the Level table first lists the tier (MUST-05.5, 06.2); null for none. */
function findTierLevel(facility: string, tier: number): number | null {
	const { levels }: { levels: readonly LevelRow[] } = currentContent;
	const index = levels.findIndex((row) =>
		row.tiers.some((unlock) => unlock.facility === facility && unlock.tier === tier),
	);
	return index === -1 ? null : index + 1;
}

function describeSlots(now: number, next: number): string {
	return next === now
		? `Queue slots stay at ${String(now)}`
		: `Queue slots: ${String(now)}, then ${String(next)}`;
}

/** How much shorter a job gets, as a whole percentage: 1000 to 800 per mille is "20%". */
function describeTimeSaved(now: number, next: number): string {
	return `${String(Math.round(((now - next) * 100) / now))}%`;
}
