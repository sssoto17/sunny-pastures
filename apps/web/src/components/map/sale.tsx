"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactElement, type RefObject } from "react";
import { shallow } from "zustand/shallow";

import {
	currentContent,
	type Action,
	type FarmState,
	type Recipe,
	type Refusal,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import type { FarmStore } from "@/client/store";
import { useFarmShallow } from "@/client/store/context";
import { Badge, Button, GoodPicture, Popover, Price, Reason } from "@/components/ui";
import { nameBuy, nameGood, phraseLotMakes, phraseShortOfCoins } from "@/components/words";

import type { Lot } from "./lots";

/**
 * The offer on a lot you can buy at your Level (ADR-0010, "Buying"; #1240's Resolution;
 * MUST-05.6): it opens downward from the lot's Buy tag, which hangs under the lot's front corner,
 * so the lot stays in view above it. It holds the name and a ×, what the lot makes as two
 * pictures with an arrow (in words for screen readers), and a full-width Buy with the price that
 * sends `buyPen` or `buyFacility` with the lot's content index and closes the offer. While the sim
 * refuses the buy, Buy is off, and the coins it says are missing show under it (#1346).
 * Pattern: the Popover atom placed below its trigger, the lot's button, whose bottom middle is the
 * footprint's front corner. Rejected: the prototype's arrowless card, which would need a new atom.
 */
export interface LotSaleProps {
	readonly lot: Lot;
	/** The lot's button: the trigger the offer opens from. */
	readonly trigger: ReactElement;
	readonly onBuy: (action: Action) => void;
	/** False while the game reconnects, which disables "Buy" (MUST-12.5); true by default. */
	readonly canAct?: boolean;
	/** Whether the offer shows: the lot's to hold, since its tag goes while the offer shows (#1345). */
	readonly isOpen: boolean;
	readonly onOpenChange: (isOpen: boolean) => void;
	/** The lot's box once the map has glided to it, which the offer stands under (#1439). */
	readonly anchor: Readonly<RefObject<Element | null>>;
	/** Whether the last press on the lot was a key's: Buy then takes the focus, so Enter buys. */
	readonly isByKey: Readonly<RefObject<boolean>>;
}

export function LotSale({
	lot,
	trigger,
	onBuy,
	canAct = true,
	isOpen,
	onOpenChange,
	anchor,
	isByKey,
}: LotSaleProps) {
	// Kept while the lot stays the same, so the offer's buy check keeps its last answer.
	const offer = useMemo(() => findOffer(lot), [lot]);
	if (offer === null) return trigger;

	return (
		<Popover
			trigger={trigger}
			title={lot.label}
			open={isOpen}
			anchor={anchor}
			onOpenChange={onOpenChange}
		>
			{(close) => (
				<OfferBody
					offer={offer}
					canAct={canAct}
					isByKey={isByKey}
					onBuy={() => {
						// Closed with the press, so a second tap of a double tap finds no Buy (#1288).
						close();
						onBuy(offer.action);
					}}
				/>
			)}
		</Popover>
	);
}

interface Offer {
	readonly price: number;
	readonly action: Action;
	/** What it makes from what, as content good ids: the first recipe's, or the pen's feed and product. */
	readonly makes: { readonly from: string; readonly to: string } | null;
}

/** The lot's price, buy action and what it makes, from the content; null for any other lot. */
export function findOffer(lot: Lot): Offer | null {
	if (lot.kind !== "pen" && lot.kind !== "facility") return null;

	if (lot.kind === "pen") {
		const pen = currentContent.pens[lot.index];
		if (pen === undefined) return null;

		const action = { type: "buyPen", pen: lot.index } as const;
		return { price: pen.price, action, makes: { from: pen.feed, to: pen.product } };
	}

	const facility = currentContent.facilities[lot.index];
	if (facility === undefined) return null;

	const recipes: readonly Recipe[] = Object.values(facility.recipes);
	const recipe = recipes[0];
	const from = recipe?.inputs[0]?.good;
	const makes =
		recipe === undefined || from === undefined ? null : { from, to: recipe.output.good };
	const action = { type: "buyFacility", facility: lot.index } as const;
	return { price: facility.price, action, makes };
}

/**
 * Why the sim refuses the buy `action` on a farm, or null when it accepts it (#1346): the one check
 * a lot's locked look and its Buy both read, a dry run of the very action a press sends (MUST-12).
 * It keeps its last answer while every slice but the farm's `time` stays the same, as the store
 * keeps them across a clock tick that changes nothing (`shareEqual`). It names no slice, since what
 * the buy reads is the sim's to know.
 */
export function createBuyCheck(action: Action): (farm: FarmState) => Refusal | null {
	let last: FarmState | null = null;
	let refusal: Refusal | null = null;
	return (farm) => {
		const slices = { ...farm, time: 0 };
		if (last === null || !shallow(slices, last)) {
			const tried = checkAction(farm, action);
			refusal = tried.ok ? null : tried.refusal;
			last = slices;
		}
		return refusal;
	};
}

interface BuyState {
	/** True while the sim refuses the buy, and until the farm loads. */
	readonly isOff: boolean;
	/** How many coins short the sim says the farm is; null when that isn't why. */
	readonly missing: number | null;
}

/** The selector for Buy's state, read through `useFarmShallow`. */
function selectBuyState(action: Action): (store: FarmStore) => BuyState {
	const findRefusal = createBuyCheck(action);
	return ({ predicted }) => {
		if (predicted === null) return { isOff: true, missing: null };

		const refusal = findRefusal(predicted);
		return { isOff: refusal !== null, missing: refusal?.kind === "coins" ? refusal.short : null };
	};
}

interface OfferBodyProps {
	readonly offer: Offer;
	readonly canAct: boolean;
	readonly isByKey: Readonly<RefObject<boolean>>;
	readonly onBuy: () => void;
}

/**
 * What the offer holds under its header. Opened by keyboard, Buy takes the focus, so Enter buys;
 * with Buy off, the focus stays where the popover puts it.
 */
function OfferBody({ offer, canAct, isByKey, onBuy }: OfferBodyProps) {
	// Buy's state alone, so the clock tick doesn't redraw an offer (#1002, decision 3).
	const selectBuy = useMemo(() => selectBuyState(offer.action), [offer.action]);
	const { isOff, missing } = useFarmShallow(selectBuy);
	const buy = useRef<HTMLDivElement>(null);
	// The popover mounts this body as it opens, so this runs once, after the press that opened it.
	useEffect(() => {
		if (isByKey.current) buy.current?.querySelector<HTMLElement>("button:enabled")?.focus();
	}, [isByKey]);
	return (
		<>
			{offer.makes !== null && <Makes from={offer.makes.from} to={offer.makes.to} />}
			<div ref={buy} className="grid">
				<Button variant="primary" isWide isDisabled={isOff || !canAct} onPress={onBuy}>
					<span className="sr-only">{nameBuy(offer.price)}</span>
					<span aria-hidden>Buy</span>
					<Price value={offer.price} />
				</Button>
			</div>
			{missing !== null && <Reason>{phraseShortOfCoins(missing)}</Reason>}
		</>
	);
}

interface MakesProps {
	readonly from: string;
	readonly to: string;
}

/** What the lot makes, as two picture chips with an arrow; a screen reader hears it in words. */
function Makes({ from, to }: MakesProps) {
	return (
		<p className="flex flex-wrap items-center gap-1.5">
			<span className="sr-only">{phraseLotMakes(from, to)}</span>
			<MakesChip good={from} />
			<ArrowRight aria-hidden className="size-4" />
			<MakesChip good={to} />
		</p>
	);
}

/**
 * One good in the offer, as a chip on a neutral Badge, as the prototype's: its picture and its
 * name, hidden from assistive tech.
 */
function MakesChip({ good }: { readonly good: string }) {
	return (
		<span aria-hidden>
			<Badge>
				<span className="inline-flex items-center gap-1">
					<GoodPicture id={good} size="xs" />
					{nameGood(good, 2)}
				</span>
			</Badge>
		</span>
	);
}
