"use client";

import { Hourglass } from "lucide-react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import type { OrderSlot } from "@sunny-pastures/sim";

import type { FarmStore } from "@/client/store";
import { GoodPicture } from "@/components/hud";
import { PickTile } from "@/components/ui";

import { formatTimeLeft, nameGood } from "./goods";

/**
 * One slot on the board's grid (#914): an open order shows only the goods it asks for, with a ×
 * on its corner to discard it; an empty slot shows the time until its next order. The counts, the
 * pay and Deliver are in the panel, for the slot the player picks.
 */
export interface OrderTileProps {
	readonly store: StoreApi<FarmStore>;
	readonly slot: OrderSlot;
	readonly index: number;
	readonly isSelected: boolean;
	readonly onPick: (index: number) => void;
	readonly onDiscard: (index: number) => void;
}

export function OrderTile({ store, slot, index, isSelected, onPick, onDiscard }: OrderTileProps) {
	const number = String(index + 1);
	const handlePick = () => {
		onPick(index);
	};
	const handleDiscard = () => {
		onDiscard(index);
	};

	if (slot.status === "empty") {
		return (
			<RefillTile
				store={store}
				refillAt={slot.refillAt}
				number={number}
				isSelected={isSelected}
				onPick={handlePick}
			/>
		);
	}

	const { goods } = slot.order;
	const names = goods.map((good) => nameGood(good.good, good.amount)).join(", ");
	return (
		<PickTile
			label={`Order ${number}: ${names}`}
			isSelected={isSelected}
			onPress={handlePick}
			dismiss={{ label: `Discard order ${number}`, onPress: handleDiscard }}
		>
			<span className={goods.length === 1 ? "grid" : "grid grid-cols-2 gap-1"}>
				{goods.map((good) => (
					<GoodPicture
						key={good.good}
						id={good.good}
						size={pictureSizes[Math.min(goods.length, 3) - 1] ?? "xs"}
					/>
				))}
			</span>
		</PickTile>
	);
}

/** One good fills the tile; two share it; three or more sit smaller in two columns. */
const pictureSizes = ["md", "sm", "xs"] as const;

interface RefillTileProps {
	readonly store: StoreApi<FarmStore>;
	readonly refillAt: number;
	readonly number: string;
	readonly isSelected: boolean;
	readonly onPick: () => void;
}

/**
 * Only an empty slot subscribes to the clock, so the rest of the board doesn't redraw every
 * second (ADR-0010, section 4: components subscribe to the slice they show).
 */
function RefillTile({ store, refillAt, number, isSelected, onPick }: RefillTileProps) {
	const now = useStore(store, (s) => s.now);
	const timeLeft = formatTimeLeft(refillAt, now);
	return (
		<PickTile
			label={`Order ${number}: new order in ${timeLeft}`}
			isSelected={isSelected}
			onPress={onPick}
		>
			<span className="grid justify-items-center gap-1 text-muted">
				<Hourglass className="size-7" />
				<span className="text-xs font-bold tabular-nums">{timeLeft}</span>
			</span>
		</PickTile>
	);
}
