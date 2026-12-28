import { Check, ChevronUp } from "lucide-react";
import { useState } from "react";

import { currentContent, type Recipe, type TierRow } from "@sunny-pastures/sim";

import { Button, Coin, Tooltip, UpgradeIcon, useDoubleTapGuard } from "@/components/ui";
import { joinWords, nameGood } from "@/components/words";

/** A facility's queue slots and job time at one tier, as content sets them (MUST-03.5, 06.2). */
type TierStats = Pick<TierRow, "slots" | "timePerMille">;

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

export interface FacilityTierSectionProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The facility's name ("Bakery"), for the confirm's question. */
	readonly label: string;
	/** The facility's tier now, from 1. */
	readonly tier: number;
	/** The sim's reason buying the next tier is refused, or null when it works. */
	readonly reason: string | null;
	readonly isReconnecting: boolean;
	/** Sends `buyTier` for the next tier: the action the dialog dry-runs for `reason`. */
	readonly onBuy: () => void;
}

/**
 * The panel's upgrade, its foot under a hairline (#941; #1144, decided in #1055; the prototype,
 * admin 14 Dec 2026; MUST-06.2): one wide red "Upgrade to tier 2 | 60" button over a muted line of
 * what the tier brings ("Tier 2: 3 slots · 20% faster · unlocks cookies"). A press asks in place,
 * over the same line: "Upgrade the bakery?", Cancel and Upgrade, as Storage asks. It repeats no
 * price and no coins left, since the button showed the price (admin, 28 Dec 2026). At the highest
 * tier, a faded "Fully upgraded". When the sim would refuse it, the button is off but focusable,
 * and the light Tooltip says the sim's reason on hover, focus or a press (MUST-12). Every number is
 * content's. Pattern: a presentational component under the dialog's container; the dialog owns the
 * dry run and the send, so the action it tests is the one it sends. Rejected: a Tier heading and a
 * block of the next tier's cost, Level and changes, which the prototype doesn't have.
 */
export function FacilityTierSection(props: FacilityTierSectionProps) {
	const { index, tier } = props;
	const content = currentContent.facilities[index];
	const now = findTierStats(index, tier);
	if (content === undefined || now === null) return null;

	// Tier 2's row is the first: undefined at the highest tier.
	const nextRow = content.tiers[tier - 1];
	return (
		<section
			aria-label="Upgrade"
			className="sticky -bottom-4 -mx-4 -mb-4 grid gap-1.5 border-t border-edge bg-card px-4 pt-2.5 pb-4 sm:rounded-b-xl"
		>
			{nextRow === undefined ? (
				<Button isWide isDisabled>
					<Check aria-hidden size={18} />
					Fully upgraded
				</Button>
			) : (
				<TierUpgrade
					{...props}
					line={describeTier(index, tier, now, nextRow)}
					price={nextRow.price}
				/>
			)}
		</section>
	);
}

interface TierUpgradeProps extends FacilityTierSectionProps {
	/** "Tier 2: 3 slots · 20% faster · unlocks cookies". */
	readonly line: string;
	readonly price: number;
}

/** The next tier's button and line, or its question in their place. */
function TierUpgrade({
	label,
	tier,
	reason,
	isReconnecting,
	onBuy,
	line,
	price,
}: TierUpgradeProps) {
	const [isAsking, setIsAsking] = useState(false);
	const [isTipOpen, setIsTipOpen] = useState(false);
	const doubleTap = useDoubleTapGuard();
	const next = String(tier + 1);
	const shown = price.toLocaleString("en");
	if (isAsking) {
		const question = `Upgrade the ${label.toLowerCase()}?`;
		const answer = (isYes: boolean) => {
			setIsAsking(false);
			if (isYes) onBuy();
		};
		return (
			<>
				<p aria-hidden className="text-center font-display font-semibold">
					{question}
				</p>
				<div role="group" aria-label={question} className="grid grid-cols-2 gap-2">
					<Button
						isWide
						onPress={() => {
							answer(false);
						}}
					>
						Cancel
					</Button>
					<Button
						variant="primary"
						isWide
						isDisabled={isReconnecting}
						onPress={() => {
							if (!doubleTap.isSecondTap()) answer(true);
						}}
					>
						Upgrade
					</Button>
				</div>
				<p className={lineClass}>{line}</p>
			</>
		);
	}

	// The panel's one next action, so red (One Red Rule, DESIGN.md): the recipes are cards.
	const button = (
		<Button
			variant="primary"
			isWide
			aria-label={`Upgrade to tier ${next} for ${String(price)} coins`}
			isRefused={reason !== null}
			isDisabled={isReconnecting}
			onPress={() => {
				if (reason !== null) {
					setIsTipOpen(true);
					return;
				}

				doubleTap.start();
				setIsAsking(true);
			}}
		>
			<UpgradeIcon arrow={<ChevronUp aria-hidden size={18} />} />
			Upgrade to tier {next}
			<span aria-hidden className="h-5 w-px bg-current opacity-35" />
			<span className="inline-flex items-center gap-1 tabular-nums">
				<Coin size="sm" />
				{shown}
			</span>
		</Button>
	);
	return (
		<>
			{reason === null ? (
				button
			) : (
				<Tooltip trigger={button} isOpen={isTipOpen} onOpenChange={setIsTipOpen}>
					{reason}
				</Tooltip>
			)}
			<p className={lineClass}>{line}</p>
		</>
	);
}

const lineClass = "text-center text-xs font-bold text-muted tabular-nums";

/**
 * What the next tier brings, in one line: its slots if they rise, how much faster its jobs run as
 * a whole percentage (1000 to 800 per mille is "20% faster"), and the recipes it unlocks.
 */
function describeTier(index: number, tier: number, now: TierStats, next: TierStats): string {
	const recipes: Readonly<Record<string, Recipe>> = currentContent.facilities[index]?.recipes ?? {};
	const unlocked = Object.values(recipes)
		.filter((recipe) => recipe.tier === tier + 1)
		.map((recipe) => nameGood(recipe.output.good, recipe.output.amount));
	const faster = Math.round(((now.timePerMille - next.timePerMille) * 100) / now.timePerMille);
	return [
		`Tier ${String(tier + 1)}`,
		[
			next.slots > now.slots ? `${String(next.slots)} slots` : null,
			`${String(faster)}% faster`,
			unlocked.length > 0 ? `unlocks ${joinWords(unlocked)}` : null,
		]
			.filter((part) => part !== null)
			.join(" · "),
	].join(": ");
}
