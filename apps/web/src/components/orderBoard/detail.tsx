"use client";

import { CircleCheck, Hourglass, Trash2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { PressEvent } from "react-aria-components";

import type { Order, OrderSlot } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import { listNeeds, selectIsReconnecting, selectStorage } from "@/client/store";
import { useFarm } from "@/client/store/context";
import {
	Button,
	Coin,
	focusTargetClass,
	GoodPicture,
	Reason,
	type ScreenPoint,
} from "@/components/ui";
import { capitalise, formatTimeLeft, nameGood } from "@/components/words";

import { findShortfall } from "./goods";

/**
 * The board's side panel (#914): the picked slot's order, with each good's have and need, what it
 * pays, Deliver and Discard; or, for an empty slot, the time until its next order. After a
 * delivery or a discard the buttons are gone, so focus moves to the panel's heading rather than
 * being lost to the page.
 */
export interface OrderDetailProps {
	readonly slot: OrderSlot;
	readonly index: number;
	/** The board asked for focus on the heading once the slot empties: after it acted on it. */
	readonly isFocusDue: boolean;
	readonly onFocused: () => void;
	/** Called with the slot and the middle of the Deliver button, where the coins spring (#1054). */
	readonly onDeliver: (index: number, at: ScreenPoint) => void;
	readonly onDiscard: (index: number) => void;
}

export function OrderDetail({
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
				<OpenOrder order={slot.order} index={index} onDeliver={onDeliver} onDiscard={onDiscard} />
			) : (
				<Refill refillAt={slot.refillAt} />
			)}
		</section>
	);
}

interface OpenOrderProps {
	readonly order: Order;
	readonly index: number;
	readonly onDeliver: (index: number, at: ScreenPoint) => void;
	readonly onDiscard: (index: number) => void;
}

function OpenOrder({ order, index, onDeliver, onDiscard }: OpenOrderProps) {
	const storage = useFarm(selectStorage);
	const isReconnecting = useFarm(selectIsReconnecting);
	if (storage === null) return null;

	const needs = listNeeds(order, storage);
	const shortfall = findShortfall(needs);

	const handleDeliver = (event: PressEvent) => {
		const box = event.target.getBoundingClientRect();
		onDeliver(index, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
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
					<Coin />
					{order.coins}
				</span>
				<span aria-hidden className="flex items-center gap-1.5">
					<Sprite id="xp" alt="" className="size-7" />
					{order.xp}
				</span>
			</p>
			{/* At the panel's foot, where the reference boards keep them, whatever the order's size. */}
			<div className="mt-auto grid gap-2">
				{/* The panel's one next action, so barn red; while the order is short it keeps its own
				    colour, faded like every disabled button (#1051). */}
				<Button
					variant="primary"
					onPress={handleDeliver}
					isDisabled={shortfall !== null || isReconnecting}
				>
					Deliver
				</Button>
				{/* A disabled button leaves the Tab order, so the reason is text beside it (BASE-03), on
				    its own row under the button (DESIGN.md, "Reason"). */}
				{shortfall !== null && <Reason>{shortfall}</Reason>}
				<Button variant="dangerQuiet" isDisabled={isReconnecting} onPress={handleDiscard}>
					<Trash2 aria-hidden className="size-4" />
					Discard
				</Button>
			</div>
		</>
	);
}

interface RefillProps {
	readonly refillAt: number;
}

/** The time until the slot's next order; it subscribes to the clock, as the tile does. */
function Refill({ refillAt }: RefillProps) {
	const now = useFarm((s) => s.now);
	return (
		<p className="flex items-center gap-2 text-muted tabular-nums">
			<Hourglass aria-hidden className="size-5 shrink-0" />
			New order in {formatTimeLeft(refillAt - now)}
		</p>
	);
}
