"use client";

import { Check, Info, Lock } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";

import {
	currentContent,
	findNextUpgrade,
	troughCapacityOf,
	type Action,
	type OwnedPen,
	type Pen,
	type PenUpgrade,
	type Refusal,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { findTroughArt } from "@/client/sprites";
import { selectPen } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import {
	Button,
	Chain,
	Coin,
	Dialog,
	GoodPicture,
	IconButton,
	Reason,
	Tooltip,
} from "@/components/ui";
import {
	phraseChainName,
	phraseChainTitle,
	phraseFeedHint,
	phraseNoneLeft,
	phrasePenSize,
	phrasePenUpgrade,
	phrasePenUpgradeEffect,
	phraseRefusal,
	phraseTroughSize,
	phraseUpgradeTag,
} from "@/components/words";

import { StoredFeed } from "./stored";
import { countHungry, findAnimalSprite, findFeedChain, findPenHead } from "./view";
import type { FeedChain } from "./view";

export interface PenDialogProps {
	/** The pen's index, in content order. */
	readonly index: number;
	/** The dialog's title: the pen's name. */
	readonly label: string;
	/** The pen's box, which the panel stands beside on a desktop (#1359). */
	readonly anchor?: RefObject<HTMLElement | null>;
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
	/** Opens the panel of the facility with index `facility`, the one that makes the pen's feed. */
	readonly onGoTo: (facility: number) => void;
	/** Called as an upgrade is bought, for its moment on the map (#1527). */
	readonly onUpgrade: (upgrade: PenUpgrade) => void;
}

/**
 * The pen's panel, beside it as a facility's (#1263, decided in #1056; #1359): the pen in small and its
 * egg line, then "Where chicken feed comes from" as a `Chain`, the hint line, and the two upgrades
 * with their next price (MUST-06.3, #862). Feeding stays on the map, which stays in view, so
 * the panel has no Feed button; short of feed its one red is the feed mill's ("Make chicken
 * feed"), which goes there. Pattern: a container component over the store and the pen's `view.ts`;
 * whether an upgrade can be bought is a dry run of the very action a press sends, so its reason is
 * the sim's own sentence and the client never restates a rule (MUST-12). Rejected: the popover with
 * the Feed button (#862), which the map's feed bubble replaces.
 */
export function PenDialog({
	index,
	label,
	anchor,
	isOpen,
	onOpenChange,
	onGoTo,
	onUpgrade,
}: PenDialogProps) {
	const pen = useFarm(selectPen(index));
	const now = useFarm((s) => s.now);
	return (
		<Dialog
			title={label}
			placement="beside"
			anchor={anchor}
			picture={<GoodPicture id={findAnimalSprite(index)} size="sm" />}
			{...(pen === null ? {} : { subtitle: findPenHead(pen, index, now).line })}
			isOpen={isOpen}
			onOpenChange={onOpenChange}
		>
			<PenBody index={index} onGoTo={onGoTo} onUpgrade={onUpgrade} />
		</Dialog>
	);
}

/** Mounted only while the dialog is open. */
function PenBody({
	index,
	onGoTo,
	onUpgrade,
}: Pick<PenDialogProps, "index" | "onGoTo" | "onUpgrade">) {
	const pen = useFarm(selectPen(index));
	const { farm, now } = useFarmPlay();
	const rule = currentContent.pens[index];
	const chain = farm === null ? null : findFeedChain(farm, index, now);
	if (pen === null || rule === undefined) return null;

	const hungry = countHungry(pen);
	const title = phraseChainTitle(rule.feed);
	return (
		<div className="grid content-start gap-3.5">
			{chain !== null && (
				<div className="grid gap-2">
					<h3 className="text-sm font-bold text-muted">{title}</h3>
					<FeedChainRow chain={chain} title={title} onGoTo={onGoTo} />
				</div>
			)}
			{chain?.call === null || chain === null ? (
				hungry > 0 && <p className="text-sm text-muted">{phraseFeedHint(rule.id, hungry)}</p>
			) : (
				<>
					<Reason>{phraseNoneLeft(rule.feed)}</Reason>
					{/* The panel's one red (One Red Rule, DESIGN.md): the feed is made at the mill. */}
					<Button
						variant="primary"
						isWide
						onPress={() => {
							onGoTo(chain.facility);
						}}
					>
						{chain.call}
					</Button>
				</>
			)}
			<StoredFeed index={index} pen={pen} />
			<PenUpgrades index={index} pen={pen} onUpgrade={onUpgrade} />
		</div>
	);
}

interface FeedChainRowProps {
	readonly chain: FeedChain;
	readonly title: string;
	readonly onGoTo: (facility: number) => void;
}

/** The chain's stops as the `Chain` atom draws them; the facility's stop goes there. */
function FeedChainRow({ chain, title, onGoTo }: FeedChainRowProps) {
	return (
		<Chain
			label={title}
			stops={chain.stops.map((stop) => ({
				label: stop.label,
				name: phraseChainName(stop.picture, stop.count, stop.label),
				picture: <GoodPicture id={stop.picture} size="sm" />,
				count: stop.count,
				isHeld: stop.isHeld,
				...(stop.stop === "mill"
					? {
							onPress: () => {
								onGoTo(chain.facility);
							},
						}
					: {}),
			}))}
		/>
	);
}

/** The pen's two upgrades, each a secondary button: the panel's red is the feed's. */
const upgrades = [
	{ type: "upgradeTrough", upgrade: "trough" },
	{ type: "addAnimal", upgrade: "animals" },
] as const satisfies readonly { type: Action["type"]; upgrade: PenUpgrade }[];

interface PenUpgradesProps {
	readonly index: number;
	readonly pen: OwnedPen;
	readonly onUpgrade: (upgrade: PenUpgrade) => void;
}

/** The two upgrades with their pictures and next prices, and the sim's reason under any that's off. */
function PenUpgrades({ index, pen, onUpgrade }: PenUpgradesProps) {
	const { farm, isReconnecting, act } = useFarmPlay();
	const rule = currentContent.pens[index];
	if (farm === null || rule === undefined) return null;

	const trough = findTroughArt();
	const tried = upgrades.map(({ type, upgrade }) => {
		const action: Action = { type, pen: index };
		const next = findNextUpgrade(rule, pen, upgrade);
		const offer = phrasePenUpgrade(rule.id, upgrade);
		const effect = phrasePenUpgradeEffect(rule.id, upgrade, ...findUpgradeStep(rule, pen, upgrade));
		const picture =
			upgrade === "animals" || trough === null ? (
				<GoodPicture id={upgrade === "animals" ? findAnimalSprite(index) : rule.feed} size="xs" />
			) : (
				<img src={trough} alt="" className="size-8 object-contain" />
			);
		return {
			action,
			upgrade,
			offer,
			effect,
			picture,
			price: next?.price ?? null,
			result: checkAction(farm, action),
		};
	});
	return (
		<section aria-label="Upgrades" className="grid grid-cols-2 gap-2 border-t border-edge pt-3">
			{/* The map shows the size as props that assistive technology can't read (#1241, BASE-03). */}
			<div aria-live="polite" className="sr-only">
				<p>{phraseTroughSize(troughCapacityOf(pen, rule))}</p>
				<p>{phrasePenSize(rule.id, pen.animals.length)}</p>
			</div>
			{tried.map(({ action, upgrade, result, ...words }) => (
				<UpgradeButton
					key={action.type}
					{...words}
					refusal={result.ok ? null : result.refusal}
					isReconnecting={isReconnecting}
					onBuy={() => {
						act(action);
						onUpgrade(upgrade);
					}}
				/>
			))}
		</section>
	);
}

interface UpgradeButtonProps {
	readonly offer: string;
	/** What it does, from content's numbers (#1527). */
	readonly effect: string;
	readonly picture: ReactNode;
	readonly price: number | null;
	/** The sim's refusal of the upgrade, or null when it can be bought. */
	readonly refusal: Refusal | null;
	readonly isReconnecting: boolean;
	readonly onBuy: () => void;
}

/**
 * One upgrade as the prototype draws it (#1056): its picture, its name and, under it, its price,
 * the Level that unlocks it or "Maxed". Hover or keyboard focus says what it does in the Tooltip
 * (#1527), with the sim's reason while it is off, which it says on a press too (#1144). A finger has
 * neither, and its tap buys, so the ⓘ on the corner says the same on a tap and never buys.
 */
function UpgradeButton({
	offer,
	effect,
	picture,
	price,
	refusal,
	isReconnecting,
	onBuy,
}: UpgradeButtonProps) {
	const [isTipOpen, setIsTipOpen] = useState(false);
	const [isInfoOpen, setIsInfoOpen] = useState(false);
	const reason = refusal === null ? null : phraseRefusal(refusal);
	// At the most, the effect already says so.
	const help = reason === null || refusal?.kind === "maxed" ? effect : `${effect} ${reason}`;
	const button = (
		<Button
			variant="secondary"
			aria-label={reason === null ? `${offer}, ${String(price)} coins` : `${offer}. ${reason}`}
			isRefused={reason !== null}
			isDisabled={isReconnecting}
			onPress={() => {
				if (reason === null) onBuy();
				else setIsTipOpen(true);
			}}
		>
			<span aria-hidden className="grid size-8 shrink-0 place-items-center">
				{picture}
			</span>
			<span className="grid justify-items-start">
				{offer}
				<span className="inline-flex items-center gap-1 text-xs text-muted tabular-nums">
					<UpgradeMark refusal={refusal} />
					{phraseUpgradeTag(refusal, price)}
				</span>
			</span>
		</Button>
	);
	return (
		<div className="relative grid">
			<Tooltip trigger={button} isOpen={isTipOpen} onOpenChange={setIsTipOpen}>
				{help}
			</Tooltip>
			<span className="absolute -right-1 -bottom-2">
				<Tooltip
					trigger={
						<IconButton
							label={`About: ${offer}`}
							variant="raised"
							size="sm"
							onPress={() => {
								setIsInfoOpen(true);
							}}
						>
							<Info aria-hidden size={16} />
						</IconButton>
					}
					isOpen={isInfoOpen}
					onOpenChange={setIsInfoOpen}
				>
					{help}
				</Tooltip>
			</span>
		</div>
	);
}

/** How many portions or animals the pen has now, and after its next `upgrade`; null at the most. */
function findUpgradeStep(
	rule: Pen,
	pen: OwnedPen,
	upgrade: PenUpgrade,
): [now: number, after: number | null] {
	const next = findNextUpgrade(rule, pen, upgrade);
	if (upgrade === "trough") {
		const capacity = next === null ? null : rule.upgrades?.trough[next.step - 1]?.capacity;
		return [troughCapacityOf(pen, rule), capacity ?? null];
	}

	return [pen.animals.length, next === null ? null : pen.animals.length + 1];
}

/** The mark before the tag: a lock while locked, a check at the most, else a coin. */
function UpgradeMark({ refusal }: Pick<UpgradeButtonProps, "refusal">) {
	if (refusal?.kind === "locked") return <Lock aria-hidden size={12} />;

	if (refusal?.kind === "maxed") return <Check aria-hidden size={12} />;

	return <Coin size="sm" />;
}
