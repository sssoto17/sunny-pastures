"use client";

import { CircleCheck, Hourglass, Trash2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import type { Order, OrderSlot } from "@sunny-pastures/sim";

import { spriteUrl } from "@/client/sprites";
import { selectIsReconnecting, selectStorage, type FarmStore } from "@/client/store";
import { GoodPicture } from "@/components/hud";
import { Button, focusTargetClass } from "@/components/ui";

import { findShortfall, formatTimeLeft, listNeeds, nameGood } from "./goods";

/**
 * The board's side panel (#914): the picked slot's order, with each good's have and need, what it
 * pays, Deliver and Discard; or, for an empty slot, the time until its next order. After a
 * delivery or a discard the buttons are gone, so focus moves to the panel's heading rather than
 * being lost to the page.
 */
export interface OrderDetailProps {
	readonly store: StoreApi<FarmStore>;
	readonly slot: OrderSlot;
	readonly index: number;
	/** The board asked for focus on the heading once the slot empties: after it acted on it. */
	readonly isFocusDue: boolean;
	readonly onFocused: () => void;
	readonly onDeliver: (index: number) => void;
	readonly onDiscard: (index: number) => void;
}

export function OrderDetail({
	store,
	slot,
	index,
	isFocusDue,
	onFocused,
	onDeliver,
	onDiscard,
}: OrderDetailProps) {
	const headingId = useId();
	const heading = useRef<HTMLHeadingElement>(null);

	useEffect(() => {
		if (!isFocusDue || slot.status !== "empty") return;

		heading.current?.focus();
		onFocused();
	}, [isFocusDue, slot.status, onFocused]);

	return (
		<section
			aria-labelledby={headingId}
			className="flex flex-col gap-4 bg-inset p-5 max-sm:border-t max-sm:border-edge"
		>
			{/* Under the dialog's title, which React Aria's Heading renders as an h3. */}
			<h4
				id={headingId}
				ref={heading}
				tabIndex={-1}
				className={`font-display text-xl font-semibold ${focusTargetClass}`}
			>
				Order {index + 1}
			</h4>
			{slot.status === "open" ? (
				<OpenOrder
					store={store}
					order={slot.order}
					index={index}
					onDeliver={onDeliver}
					onDiscard={onDiscard}
				/>
			) : (
				<Refill store={store} refillAt={slot.refillAt} />
			)}
		</section>
	);
}

interface OpenOrderProps {
	readonly store: StoreApi<FarmStore>;
	readonly order: Order;
	readonly index: number;
	readonly onDeliver: (index: number) => void;
	readonly onDiscard: (index: number) => void;
}

function OpenOrder({ store, order, index, onDeliver, onDiscard }: OpenOrderProps) {
	const storage = useStore(store, selectStorage);
	const isReconnecting = useStore(store, selectIsReconnecting);
	if (storage === null) return null;

	const needs = listNeeds(order, storage);
	const shortfall = findShortfall(needs);

	const handleDeliver = () => {
		onDeliver(index);
	};
	const handleDiscard = () => {
		onDiscard(index);
	};

	return (
		<>
			<ul aria-label="Goods" className="grid gap-1.5">
				{needs.map((need) => (
					<li key={need.good} className="flex items-center gap-3 rounded-lg bg-card p-1.5 pr-3">
						<GoodPicture id={need.good} size="sm" />
						<span className="sr-only">
							{capitalise(nameGood(need.good, need.amount))}: have {need.have}, need {need.amount}
						</span>
						{/* Have over need, as the reference boards show it; the sentence above reads it out. */}
						<span aria-hidden className="font-bold tabular-nums">
							{need.have} / {need.amount}
						</span>
						{need.have >= need.amount && (
							<CircleCheck aria-hidden className="ml-auto size-5 shrink-0 text-success" />
						)}
					</li>
				))}
			</ul>
			<p className="flex items-center gap-4 text-lg font-bold tabular-nums">
				<span className="sr-only">
					Pays {order.coins} coins and {order.xp} XP
				</span>
				<span aria-hidden className="flex items-center gap-1.5">
					<img src={spriteUrl("coins")} alt="" className="size-7" />
					{order.coins}
				</span>
				<span aria-hidden className="flex items-center gap-1.5">
					<img src={spriteUrl("xp")} alt="" className="size-7" />
					{order.xp}
				</span>
			</p>
			{/* A disabled button leaves the Tab order, so the reason is text beside it (BASE-03). */}
			{shortfall !== null && <p className="text-sm text-muted">{shortfall}</p>}
			{/* At the panel's foot, where the reference boards keep them, whatever the order's size. */}
			<div className="mt-auto grid gap-2">
				{/* The panel shows one order, so its Deliver is the screen's one barn red only when the
				    farm can deliver it (the One Red Rule). */}
				<Button
					variant={shortfall === null ? "primary" : "secondary"}
					onPress={handleDeliver}
					isDisabled={shortfall !== null || isReconnecting}
				>
					Deliver
				</Button>
				<Button variant="dangerQuiet" isDisabled={isReconnecting} onPress={handleDiscard}>
					<Trash2 aria-hidden className="size-4" />
					Discard
				</Button>
			</div>
		</>
	);
}

interface RefillProps {
	readonly store: StoreApi<FarmStore>;
	readonly refillAt: number;
}

/** The time until the slot's next order; it subscribes to the clock, as the tile does. */
// Exported for the list's slot view until the grid replaces it (#914).
export function Refill({ store, refillAt }: RefillProps) {
	const now = useStore(store, (s) => s.now);
	return (
		<p className="flex items-center gap-2 text-muted tabular-nums">
			<Hourglass aria-hidden className="size-5 shrink-0" />
			New order in {formatTimeLeft(refillAt, now)}
		</p>
	);
}

export function capitalise(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
