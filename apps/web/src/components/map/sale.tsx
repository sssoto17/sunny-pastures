"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useRef, type ReactElement } from "react";

import { currentContent, type Action, type Recipe } from "@sunny-pastures/sim";

import { selectCoins } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { findUnlockLevel } from "@/client/unlocks";
import { Badge, Button, GoodPicture, Popover, Price, Reason } from "@/components/ui";
import { nameBuy, nameGood, phraseLotMakes, phraseShortOfCoins } from "@/components/words";

import type { Lot } from "./lots";

/**
 * The offer on a lot you can buy at your Level (ADR-0010, "Buying"; #1240's Resolution;
 * MUST-05.6): it opens downward from the lot's Buy tag, which hangs under the lot's front corner,
 * so the lot stays in view above it. It holds the name and a ×, what the lot makes as two
 * pictures with an arrow (in words for screen readers), and a full-width Buy with the price that
 * sends `buyPen` or `buyFacility` with the lot's content index and closes the offer. While the
 * coins fall short, Buy is off and the reason shows under it; the sim still decides.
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
	/** True when a key opened it: Buy then takes the focus, so Enter buys. @default false */
	readonly isByKey?: boolean;
	/** Told as the offer shows and goes, so the lot's tag goes while it shows. */
	readonly onShownChange?: (isShown: boolean) => void;
}

export function LotSale({
	lot,
	trigger,
	onBuy,
	canAct = true,
	isByKey = false,
	onShownChange,
}: LotSaleProps) {
	const offer = findOffer(lot);
	if (offer === null) return trigger;

	return (
		<Popover trigger={trigger} title={lot.label}>
			{(close) => (
				<OfferBody
					offer={offer}
					canAct={canAct}
					isByKey={isByKey}
					onShownChange={onShownChange}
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
	/** The Level that unlocks it, from 1. */
	readonly level: number;
	readonly action: Action;
	/** What it makes from what, as content good ids: the first recipe's, or the pen's feed and product. */
	readonly makes: { readonly from: string; readonly to: string } | null;
}

/** The lot's price, unlocking Level, buy action and what it makes, from the content; null for any other lot. */
export function findOffer(lot: Lot): Offer | null {
	if (lot.kind !== "pen" && lot.kind !== "facility") return null;

	if (lot.kind === "pen") {
		const pen = currentContent.pens[lot.index];
		if (pen === undefined) return null;

		const level = unlockLevel(pen.id, "pens");
		if (level === null) return null;

		const action = { type: "buyPen", pen: lot.index } as const;
		return { price: pen.price, level, action, makes: { from: pen.feed, to: pen.product } };
	}

	const facility = currentContent.facilities[lot.index];
	if (facility === undefined) return null;

	const level = unlockLevel(facility.id, "facilities");
	if (level === null) return null;

	const recipes: readonly Recipe[] = Object.values(facility.recipes);
	const recipe = recipes[0];
	const from = recipe?.inputs[0]?.good;
	const makes =
		recipe === undefined || from === undefined ? null : { from, to: recipe.output.good };
	const action = { type: "buyFacility", facility: lot.index } as const;
	return { price: facility.price, level, action, makes };
}

/** The Level whose row of the Level table first lists `id` under `unlocks` (MUST-05.3, 05.6). */
function unlockLevel(id: string, unlocks: "pens" | "facilities"): number | null {
	// A lot no Level unlocks has no offer: it can't be bought, so it has no popover.
	return findUnlockLevel((row) => row[unlocks].includes(id));
}

interface OfferBodyProps {
	readonly offer: Offer;
	readonly canAct: boolean;
	readonly isByKey: boolean;
	readonly onShownChange: ((isShown: boolean) => void) | undefined;
	readonly onBuy: () => void;
}

/**
 * What the offer holds under its header. Opened by keyboard, Buy takes the focus, so Enter buys;
 * with Buy off, the focus stays where the popover puts it.
 */
function OfferBody({ offer, canAct, isByKey, onShownChange, onBuy }: OfferBodyProps) {
	// The coins alone, so the clock tick doesn't redraw an offer (#1002, decision 3).
	const coins = useFarm(selectCoins) ?? 0;
	const missing = offer.price - coins;
	const isOff = missing > 0 || !canAct;
	const buy = useRef<HTMLDivElement>(null);
	// Read as it opens only: a key pressed later moves the focus itself.
	const isFocusedOnOpen = useRef(isByKey);
	useEffect(() => {
		if (isFocusedOnOpen.current) buy.current?.querySelector<HTMLElement>("button:enabled")?.focus();
	}, []);
	// The popover mounts this body only while it shows, so its life is the offer's.
	useEffect(() => {
		onShownChange?.(true);
		return () => onShownChange?.(false);
	}, [onShownChange]);
	return (
		<>
			{offer.makes !== null && <Makes from={offer.makes.from} to={offer.makes.to} />}
			<div ref={buy} className="grid">
				<Button variant="primary" isWide isDisabled={isOff} onPress={onBuy}>
					<span className="sr-only">{nameBuy(offer.price)}</span>
					<span aria-hidden>Buy</span>
					<Price value={offer.price} />
				</Button>
			</div>
			{missing > 0 && <Reason>{phraseShortOfCoins(missing)}</Reason>}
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
