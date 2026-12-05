"use client";

import { Coins } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import type { Order, OrderAction, OrderSlot } from "@sunny-pastures/sim";

import { selectIsReconnecting, selectStorage, type FarmStore } from "@/client/store";
import { Button, Dialog, focusTargetClass } from "@/components/ui";

import { findShortfall, formatTimeLeft, listNeeds, nameGood } from "./goods";

/**
 * One slot of the board: its open order, or the time left until it refills. After a delivery or a
 * discard the slot's buttons are gone, so focus moves to the slot's heading rather than being
 * lost to the page.
 */
export interface OrderSlotViewProps {
	readonly store: StoreApi<FarmStore>;
	readonly slot: OrderSlot;
	readonly index: number;
	/** The order to deliver next: its Deliver is the board's one primary button. */
	readonly isNext?: boolean;
}

export function OrderSlotView({ store, slot, index, isNext = false }: OrderSlotViewProps) {
	const headingId = useId();
	const heading = useRef<HTMLHeadingElement>(null);
	const [isFocusDue, setIsFocusDue] = useState(false);
	const number = index + 1;

	useEffect(() => {
		if (!isFocusDue || slot.status !== "empty") return;

		heading.current?.focus();
		setIsFocusDue(false);
	}, [isFocusDue, slot.status]);

	const handleAct = (type: OrderAction["type"]) => {
		setIsFocusDue(true);
		store.getState().act({ type, slot: index });
	};

	return (
		<li aria-labelledby={headingId} className="grid gap-2 py-3">
			{/* Under the dialog's title, which React Aria's Heading renders as an h3. */}
			<h4 id={headingId} ref={heading} tabIndex={-1} className={`text-lg ${focusTargetClass}`}>
				Order {number}
			</h4>
			{slot.status === "open" ? (
				<OpenOrder
					store={store}
					order={slot.order}
					number={number}
					isNext={isNext}
					onAct={handleAct}
				/>
			) : (
				<Refill store={store} refillAt={slot.refillAt} />
			)}
		</li>
	);
}

interface OpenOrderProps {
	readonly store: StoreApi<FarmStore>;
	readonly order: Order;
	readonly number: number;
	readonly isNext: boolean;
	readonly onAct: (type: OrderAction["type"]) => void;
}

function OpenOrder({ store, order, number, isNext, onAct }: OpenOrderProps) {
	const storage = useStore(store, selectStorage);
	const isReconnecting = useStore(store, selectIsReconnecting);
	const [isConfirming, setIsConfirming] = useState(false);
	if (storage === null) return null;

	const needs = listNeeds(order, storage);
	const shortfall = findShortfall(needs);

	const handleDeliver = () => {
		onAct("deliver");
	};
	const handleDiscard = () => {
		setIsConfirming(true);
	};
	const handleConfirm = () => {
		setIsConfirming(false);
		onAct("discard");
	};
	const handleKeep = () => {
		setIsConfirming(false);
	};

	return (
		<>
			<ul aria-label="Goods" className="text-sm tabular-nums">
				{needs.map((need) => (
					<li key={need.good}>
						{capitalise(nameGood(need.good, need.amount))}: have {need.have}, need {need.amount}
					</li>
				))}
			</ul>
			<p className="flex items-center gap-2 text-sm font-bold tabular-nums">
				<Coins aria-hidden className="size-4 shrink-0 text-warning" />
				<span>
					Pays {order.coins} coins and {order.xp} XP
				</span>
			</p>
			{/* A disabled button leaves the Tab order, so the reason is text beside it (BASE-03). */}
			{shortfall !== null && <p className="text-sm text-muted">{shortfall}</p>}
			<div className="flex flex-wrap gap-2">
				<Button
					variant={isNext ? "primary" : "secondary"}
					onPress={handleDeliver}
					isDisabled={shortfall !== null || isReconnecting}
				>
					Deliver
				</Button>
				<Button variant="quiet" isDisabled={isReconnecting} onPress={handleDiscard}>
					Discard
				</Button>
			</div>
			<Dialog
				title={`Discard order ${String(number)}?`}
				isOpen={isConfirming}
				onOpenChange={setIsConfirming}
			>
				<p>A new order takes its place after a wait.</p>
				<div className="flex flex-wrap justify-end gap-2">
					<Button onPress={handleKeep}>Keep it</Button>
					<Button variant="danger" isDisabled={isReconnecting} onPress={handleConfirm}>
						Discard order
					</Button>
				</div>
			</Dialog>
		</>
	);
}

interface RefillProps {
	readonly store: StoreApi<FarmStore>;
	readonly refillAt: number;
}

/**
 * Only this subscribes to the clock, so the rest of the board doesn't redraw every second
 * (ADR-0010, section 4: components subscribe to the slice they show).
 */
function Refill({ store, refillAt }: RefillProps) {
	const now = useStore(store, (s) => s.now);
	return (
		<p className="text-sm text-muted tabular-nums">New order in {formatTimeLeft(refillAt, now)}</p>
	);
}

function capitalise(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
