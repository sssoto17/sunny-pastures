"use client";

import { useCallback, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import type { OrderSlot } from "@sunny-pastures/sim";

import { spriteUrl } from "@/client/sprites";
import {
	selectIsReconnecting,
	selectOrders,
	selectStorage,
	type FarmStorage,
	type FarmStore,
} from "@/client/store";
import {
	Button,
	Dialog,
	SheetDialog,
	TileButton,
	useOpenState,
	type OpenState,
} from "@/components/ui";

import { OrderDetail } from "./detail";
import { countDeliverable } from "./goods";
import { OrderTile } from "./tile";

// The goods' copy and counts, for the facility dialog (#603), which reads the same silo and barn.
export { formatTimeLeft, joinWords, listNeeds, nameGood } from "./goods";

/**
 * The order board (MUST-04; ADR-0010): an "Orders" HUD tile (#911), its badge counting the orders
 * the farm can deliver, that opens the board (#914). The board is a sheet dialog with a grid of
 * slot tiles, each showing only the goods its order asks for, and a side panel with the picked
 * order's counts, pay, Deliver and Discard. Discarding, from the panel or a tile's ×, asks first.
 * It reads the predicted farm through the store's selectors and sends `deliver` and `discard`
 * through `act`, so the board changes at once and rolls back if the server refuses (MUST-12).
 * Pattern: master and detail in one modal, as a game's order board is; rejected: a list with every
 * order's detail inline (#606), which the admin found too busy for a grid of more slots.
 */
export interface OrderBoardProps {
	readonly store: StoreApi<FarmStore>;
	/** Shared with the map's order stall, which opens the same board (#950); its own if left out. */
	readonly open?: OpenState;
}

export function OrderBoard({ store, open }: OrderBoardProps) {
	const { isOpen, onOpenChange } = useOpenState(open);
	// The slot the player picked; null until they pick, so the board opens on the next order.
	const [picked, setPicked] = useState<number | null>(null);
	// The slot whose discard waits for the player's answer.
	const [discarding, setDiscarding] = useState<number | null>(null);
	// The confirm's number outlives `discarding`, so its title holds while the dialog fades out.
	const [asked, setAsked] = useState(0);
	const [isFocusDue, setIsFocusDue] = useState(false);
	const board = useStore(store, selectOrders);
	const storage = useStore(store, selectStorage);
	const isReconnecting = useStore(store, selectIsReconnecting);
	const deliverable = countDeliverable(board, storage);
	const selected = picked ?? pickFirst(board, storage);
	const slot = board[selected];

	const handleOpen = () => {
		onOpenChange(true);
	};
	const handleFocused = useCallback(() => {
		setIsFocusDue(false);
	}, []);
	const handleDeliver = (index: number) => {
		setPicked(index);
		setIsFocusDue(true);
		store.getState().act({ type: "deliver", slot: index });
	};
	const handleAskDiscard = (index: number) => {
		setAsked(index);
		setDiscarding(index);
	};
	const handleKeep = () => {
		setDiscarding(null);
	};
	const handleConfirm = () => {
		if (discarding === null) return;

		// The discarded slot is picked, so its refill time shows in the panel, and its heading takes
		// focus, since the button that held it is gone.
		setPicked(discarding);
		setIsFocusDue(true);
		setDiscarding(null);
		store.getState().act({ type: "discard", slot: discarding });
	};

	return (
		<>
			<TileButton
				label="Orders"
				icon={<img src={spriteUrl("orderBoard")} alt="" className="size-11" />}
				attention={deliverable > 0 ? { count: deliverable, words: "to deliver" } : null}
				onPress={handleOpen}
			/>
			<SheetDialog
				title="Orders"
				icon={<img src={spriteUrl("orderBoard")} alt="" className="size-8" />}
				isOpen={isOpen}
				onOpenChange={onOpenChange}
			>
				<div className="grid min-h-full content-start sm:grid-cols-[minmax(0,1fr)_15rem] sm:content-stretch">
					<ul
						aria-label="Order slots"
						className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] content-start gap-3 p-4 sm:p-5"
					>
						{board.map((each, index) => (
							// A slot's place on the board is its identity: slots never move (MUST-04.1).
							<li key={index}>
								<OrderTile
									store={store}
									slot={each}
									index={index}
									isSelected={index === selected}
									onPick={setPicked}
									onDiscard={handleAskDiscard}
								/>
							</li>
						))}
					</ul>
					{slot !== undefined && (
						<OrderDetail
							store={store}
							slot={slot}
							index={selected}
							isFocusDue={isFocusDue}
							onFocused={handleFocused}
							onDeliver={handleDeliver}
							onDiscard={handleAskDiscard}
						/>
					)}
				</div>
				<Dialog
					title={`Discard order ${String(asked + 1)}?`}
					isOpen={discarding !== null}
					onOpenChange={handleKeep}
				>
					<p>A new order takes its place after a wait.</p>
					<div className="flex flex-wrap justify-end gap-2">
						<Button onPress={handleKeep}>Keep it</Button>
						<Button variant="danger" isDisabled={isReconnecting} onPress={handleConfirm}>
							Discard order
						</Button>
					</div>
				</Dialog>
			</SheetDialog>
		</>
	);
}

/**
 * The slot the board opens on: the first order the farm can deliver, else the first open order,
 * else the first slot.
 */
function pickFirst(board: readonly OrderSlot[], storage: FarmStorage | null): number {
	const next = board.findIndex((slot) => countDeliverable([slot], storage) > 0);
	if (next !== -1) return next;

	return Math.max(
		0,
		board.findIndex((slot) => slot.status === "open"),
	);
}
