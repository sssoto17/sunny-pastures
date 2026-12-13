"use client";

import { Coins } from "lucide-react";
import type { ReactElement } from "react";

import { currentContent, type Action } from "@sunny-pastures/sim";

import { selectCoins } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Button, Popover } from "@/components/ui";
import { findUnlockLevel } from "@/components/unlocks";

import type { Lot } from "./lots";

/**
 * A lot for sale (ADR-0010, "Buying": a dashed outline of its footprint with a price badge;
 * MUST-05.6): the popover that opens from its outline (the badge takes no press). It shows the
 * name, the price and the Level that unlocks it, and a "Buy" that sends `buyPen` or `buyFacility`
 * with the lot's content index. While the farm's Level or coins fall short, "Buy" is disabled and
 * the reason shows beside it; the sim still decides.
 */
export interface LotSaleProps {
	readonly lot: Lot;
	/** The farm's Level, from 1. */
	readonly level: number;
	/** The lot's outline: the `Button` the popover opens from. */
	readonly trigger: ReactElement;
	readonly onBuy: (action: Action) => void;
	/** False while the game reconnects, which disables "Buy" (MUST-12.5); true by default. */
	readonly canAct?: boolean;
}

export function LotSale({ lot, level, trigger, onBuy, canAct = true }: LotSaleProps) {
	// The coins alone, so the clock tick doesn't redraw a lot for sale (#1002, decision 3).
	const coins = useFarm(selectCoins) ?? 0;
	const offer = findOffer(lot);
	if (offer === null) return trigger;

	const reason = findReason(offer, coins, level);
	const handleBuy = () => {
		onBuy(offer.action);
	};
	return (
		<Popover trigger={trigger} label={lot.label}>
			<h3 className="text-lg">{lot.label}</h3>
			<div className="grid gap-0.5">
				<p className="flex items-center gap-2 font-bold tabular-nums">
					<Coins aria-hidden className="size-5 shrink-0 text-warning" />{" "}
					{offer.price.toLocaleString("en")} coins
				</p>
				<p className="text-sm text-muted">Unlocks at Level {String(offer.level)}</p>
			</div>
			{reason !== null && <p className="text-sm">{reason}</p>}
			<Button variant="primary" isDisabled={reason !== null || !canAct} onPress={handleBuy}>
				Buy
			</Button>
		</Popover>
	);
}

interface Offer {
	readonly price: number;
	/** The Level that unlocks it, from 1. */
	readonly level: number;
	readonly action: Action;
}

/** The lot's price, unlocking Level and buy action from the content; null for any other lot. */
export function findOffer(lot: Lot): Offer | null {
	if (lot.kind !== "pen" && lot.kind !== "facility") return null;

	if (lot.kind === "pen") {
		const pen = currentContent.pens[lot.index];
		if (pen === undefined) return null;

		const level = unlockLevel(pen.id, "pens");
		if (level === null) return null;

		return { price: pen.price, level, action: { type: "buyPen", pen: lot.index } };
	}

	const facility = currentContent.facilities[lot.index];
	if (facility === undefined) return null;

	const level = unlockLevel(facility.id, "facilities");
	if (level === null) return null;

	return { price: facility.price, level, action: { type: "buyFacility", facility: lot.index } };
}

/** The Level whose row of the Level table first lists `id` under `unlocks` (MUST-05.3, 05.6). */
function unlockLevel(id: string, unlocks: "pens" | "facilities"): number | null {
	// A lot no Level unlocks has no offer: it can't be bought, so it has no popover.
	return findUnlockLevel((row) => row[unlocks].includes(id));
}

/** Why "Buy" is off, as a sentence a player reads; null when the farm can buy it. */
function findReason(offer: Offer, coins: number, level: number): string | null {
	if (level < offer.level) return `Reach Level ${String(offer.level)} to buy this.`;
	if (coins < offer.price) {
		const missing = offer.price - coins;
		return `You need ${String(missing)} more ${missing === 1 ? "coin" : "coins"} to buy this.`;
	}

	return null;
}
