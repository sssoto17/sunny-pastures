"use client";

import {
	currentContent,
	findNextUpgrade,
	type Action,
	type OwnedPen,
	type PenUpgrade,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { findArtUrl } from "@/client/sprites";
import { selectPen } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { Button, Chain, Coin, Dialog, GoodPicture, Reason } from "@/components/ui";
import {
	phraseChainName,
	phraseChainTitle,
	phraseFeedHint,
	phraseNoneLeft,
	phrasePenUpgrade,
	phraseRefusal,
} from "@/components/words";

import { countHungry, findAnimalSprite, findFeedChain, findPenHead, type FeedChain } from "./view";

export interface PenDialogProps {
	/** The pen's index, in content order. */
	readonly index: number;
	/** The dialog's title: the pen's name. */
	readonly label: string;
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
	/** Opens the panel of the facility with index `facility`, the one that makes the pen's feed. */
	readonly onGoTo: (facility: number) => void;
}

/**
 * The pen's panel, the facility panel's dock (#1263, decided in #1056): the pen in small and its
 * egg line, then "Where chicken feed comes from" as a `Chain`, the hint line, and the two upgrades
 * with their next price (MUST-06.3, #862). Feeding stays on the map, which the dock leaves in view,
 * so the panel has no Feed button; short of feed its one red is the feed mill's ("Make chicken
 * feed"), which goes there. Pattern: a container component over the store and the pen's `view.ts`;
 * whether an upgrade can be bought is a dry run of the very action a press sends, so its reason is
 * the sim's own sentence and the client never restates a rule (MUST-12). Rejected: the popover with
 * the Feed button (#862), which the map's feed bubble replaces.
 */
export function PenDialog({ index, label, isOpen, onOpenChange, onGoTo }: PenDialogProps) {
	const pen = useFarm(selectPen(index));
	const now = useFarm((s) => s.now);
	const id = currentContent.pens[index]?.id ?? "";
	return (
		<Dialog
			title={label}
			placement="dock"
			picture={<GoodPicture id={id} size="sm" />}
			{...(pen === null ? {} : { subtitle: findPenHead(pen, index, now).line })}
			isOpen={isOpen}
			onOpenChange={onOpenChange}
		>
			<PenBody index={index} onGoTo={onGoTo} />
		</Dialog>
	);
}

/** Mounted only while the dialog is open. */
function PenBody({ index, onGoTo }: Pick<PenDialogProps, "index" | "onGoTo">) {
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
			<PenUpgrades index={index} pen={pen} />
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
}

/** The two upgrades with their pictures and next prices, and the sim's reason under any that's off. */
function PenUpgrades({ index, pen }: PenUpgradesProps) {
	const { farm, isReconnecting, act } = useFarmPlay();
	const rule = currentContent.pens[index];
	if (farm === null || rule === undefined) return null;

	const trough = findArtUrl("props/feed_trough_1.webp");
	const tried = upgrades.map(({ type, upgrade }) => {
		const action: Action = { type, pen: index };
		const next = findNextUpgrade(rule, pen, upgrade);
		const offer = phrasePenUpgrade(rule.id, upgrade);
		const picture =
			upgrade === "animals" || trough === null ? (
				<GoodPicture id={upgrade === "animals" ? findAnimalSprite(index) : rule.feed} size="xs" />
			) : (
				<img src={trough} alt="" className="size-8 object-contain" />
			);
		return {
			action,
			offer,
			picture,
			price: next?.price ?? null,
			result: checkAction(farm, action),
		};
	});
	return (
		<section aria-label="Upgrades" className="grid gap-2 border-t border-edge pt-3">
			<div className="grid grid-cols-2 gap-2">
				{tried.map(({ action, offer, picture, price, result }) => (
					<Button
						key={action.type}
						variant="secondary"
						isDisabled={!result.ok || isReconnecting}
						onPress={() => {
							act(action);
						}}
					>
						<span aria-hidden>{picture}</span>
						{price === null ? (
							offer
						) : (
							<>
								{offer}, <Coin size="sm" /> {String(price)} coins
							</>
						)}
					</Button>
				))}
			</div>
			{tried.map(({ action, result }) =>
				result.ok ? null : <Reason key={action.type}>{phraseRefusal(result.refusal)}</Reason>,
			)}
		</section>
	);
}
