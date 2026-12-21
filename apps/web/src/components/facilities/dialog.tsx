"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import { currentContent, type Action, type Refusal } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { isSpriteId, Sprite } from "@/client/sprites";
import { selectFacility, selectLevel, selectStorage } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { Dialog, GoodPicture, PhoneSheet, RecipeTile } from "@/components/ui";
import { capitalise, nameGood, phraseRefusal } from "@/components/words";

import { FacilityAddOnSection } from "./addOns";
import { FacilityQueue } from "./queue";
import { FacilityTierSection } from "./tier";
import { findPanelLine, listAddOns, listRecipeCards } from "./view";

export interface FacilityDialogProps {
	/** The facility's index, in content order. */
	readonly index: number;
	/** The dialog's title: the facility's name. */
	readonly label: string;
	/** The lot's box, which the panel stands beside on a desktop (#1359). */
	readonly anchor: RefObject<HTMLElement | null>;
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
	/** A recipe started: the lot shows "+1 queued" by the building. */
	readonly onQueued: (good: string) => void;
	/** A press the sim refused: the lot shows why beside the building, so the panel stays put. */
	readonly onRefused: (refusal: Refusal) => void;
}

/**
 * The facility's panel, beside its building (#1359), with no tabs (#1144, admin 14 Dec 2026, decided
 * in #1055): the queue, which only reads (the map's token collects, #1054), the recipes as tiles three
 * across with a press to start, its add-ons (#942), and last its tier with the next one's upgrade
 * (#941). Whether a recipe can start, or the next tier or an add-on be bought is asked of the
 * shared sim by a dry run of the same action, so a tile that can't start shows the sim's own
 * refusal, phrased by `words/` (#1052), and the client never restates a rule (MUST-12). Rejected:
 * re-deriving the tier, add-on, queue and storage checks here, which would drift from the sim; tabs
 * for recipes, add-ons and upgrade (#1055), which hid two of the three.
 */
export function FacilityDialog({ anchor, isOpen, onOpenChange, ...body }: FacilityDialogProps) {
	const facility = useFarm(selectFacility(body.index));
	const id = currentContent.facilities[body.index]?.id ?? "";
	return (
		<Dialog
			title={body.label}
			placement="beside"
			anchor={anchor}
			{...(isSpriteId(id) ? { picture: <Sprite id={id} alt="" /> } : {})}
			{...(facility === null ? {} : { subtitle: findPanelLine(body.index, facility.tier) })}
			isOpen={isOpen}
			onOpenChange={onOpenChange}
		>
			<FacilityBody {...body} />
		</Dialog>
	);
}

/** Mounted only while the dialog is open. */
function FacilityBody({
	index,
	label,
	onQueued,
	onRefused,
}: Omit<FacilityDialogProps, "anchor" | "isOpen" | "onOpenChange">) {
	const facility = useFarm(selectFacility(index));
	const { farm, isReconnecting, act } = useFarmPlay();
	const storage = useFarm(selectStorage);
	const level = useFarm(selectLevel) ?? 1;
	const sheet = useRecipeSheet();
	if (facility === null || farm === null || storage === null) return null;

	const handleAct = (action: Action) => {
		act(action);
	};
	const tierAction: Action = { type: "buyTier", facility: index, tier: facility.tier + 1 };
	const tierBought = checkAction(farm, tierAction);
	return (
		// An open sheet needs room for a row of recipes: the panel grows for it on a phone.
		<div className={`relative grid content-start gap-3.5 ${sheet.isOpen ? "max-sm:min-h-96" : ""}`}>
			{/* On a phone only: on a desktop the hover has the queue (the prototype, admin 14 Dec 2026). */}
			<div ref={sheet.queueBox} className="sm:hidden">
				<FacilityQueue index={index} onAdd={sheet.show} onChange={sheet.show} />
			</div>
			<PhoneSheet label="Recipes" isOpen={sheet.isOpen} top={sheet.top} onClose={sheet.close}>
				{/* Three across, each row as tall as its tallest card, so the cards line up (#1055). */}
				<ul
					ref={sheet.recipes}
					aria-label="Recipes"
					className="grid auto-rows-fr grid-cols-3 gap-2"
				>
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
									const tried = checkAction(farm, card.action);
									if (!tried.ok) {
										onRefused(tried.refusal);
										return false;
									}

									handleAct(card.action);
									onQueued(card.good);
									// A pick, or a start from a "+", is done with the sheet (#1055).
									sheet.close();
									return true;
								}}
							/>
						</li>
					))}
				</ul>
			</PhoneSheet>
			<FacilityAddOnSection
				addOns={listAddOns(farm, index, level)}
				isReconnecting={isReconnecting}
				onBuy={(addOn) => {
					handleAct({ type: "buyAddOn", facility: index, addOn });
				}}
				onSwitch={(addOn, isOn) => {
					handleAct({ type: "setAddOn", facility: index, addOn, on: isOn });
				}}
			/>
			<FacilityTierSection
				index={index}
				label={label}
				tier={facility.tier}
				coins={farm.coins}
				reason={tierBought.ok ? null : phraseRefusal(tierBought.refusal)}
				isReconnecting={isReconnecting}
				onBuy={() => {
					handleAct(tierAction);
				}}
			/>
		</div>
	);
}

/**
 * The recipes' sheet on a phone (#1144, decided in #1055): a free slot's "+" or the Loop card's
 * "Change" slides it up to just under the queue, and the first tile takes focus; on a desktop the
 * recipes are right below, so only the focus moves.
 */
function useRecipeSheet() {
	// `shown` counts the shows, so a second "+" on a desktop, where the sheet never closes, still
	// moves the focus.
	const [sheet, setSheet] = useState({ isOpen: false, top: 0, shown: 0 });
	const queueBox = useRef<HTMLDivElement>(null);
	const recipes = useRef<HTMLUListElement>(null);
	useEffect(() => {
		if (sheet.shown > 0) recipes.current?.querySelector("button")?.focus();
	}, [sheet.shown]);

	return {
		isOpen: sheet.isOpen,
		top: sheet.top,
		queueBox,
		recipes,
		show: () => {
			const box = queueBox.current;
			setSheet((now) => ({
				isOpen: true,
				top: box === null ? 0 : box.offsetTop + box.offsetHeight + 8,
				shown: now.shown + 1,
			}));
		},
		close: () => {
			setSheet((now) => ({ ...now, isOpen: false }));
		},
	};
}
