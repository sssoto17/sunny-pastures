"use client";

import { useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import { spriteUrl } from "@/client/sprites";
import { selectOrders, selectStorage, type FarmStore } from "@/client/store";
import { Button, Dialog, TileButton } from "@/components/ui";

import { countDeliverable } from "./goods";
import { OrderSlotView } from "./slot";

// The goods' copy and counts, for the facility dialog (#603), which reads the same silo and barn.
export { formatTimeLeft, joinWords, listNeeds, nameGood } from "./goods";

/**
 * The order board (MUST-04; ADR-0010): an "Orders" HUD tile (#911), its badge counting the orders
 * the farm can deliver, that opens the board as a dialog with one entry per slot. It reads the
 * predicted farm through the store's selectors and sends `deliver` and `discard` through `act`, so
 * the board changes at once and rolls back if the server refuses (MUST-12). The HUD (#600) hosts
 * the button once it lands; until then the game mounts it.
 */
export interface OrderBoardProps {
	readonly store: StoreApi<FarmStore>;
}

export function OrderBoard({ store }: OrderBoardProps) {
	const [isOpen, setIsOpen] = useState(false);
	const board = useStore(store, selectOrders);
	const storage = useStore(store, selectStorage);
	const deliverable = countDeliverable(board, storage);
	// The first order the farm can deliver gets the board's one barn-red Deliver (One Red Rule).
	const nextIndex = board.findIndex((slot) => countDeliverable([slot], storage) > 0);

	const handleOpen = () => {
		setIsOpen(true);
	};
	const handleClose = () => {
		setIsOpen(false);
	};

	return (
		<>
			<TileButton
				label="Orders"
				icon={<img src={spriteUrl("orderBoard")} alt="" className="size-11" />}
				attention={deliverable > 0 ? { count: deliverable, words: "to deliver" } : null}
				onPress={handleOpen}
			/>
			<Dialog title="Orders" isOpen={isOpen} onOpenChange={setIsOpen}>
				<ul aria-label="Order slots" className="-mt-2 divide-y divide-edge">
					{board.map((slot, index) => (
						// A slot's place on the board is its identity: slots never move (MUST-04.1).
						<OrderSlotView
							key={index}
							store={store}
							slot={slot}
							index={index}
							isNext={index === nextIndex}
						/>
					))}
				</ul>
				<div className="flex justify-end">
					<Button variant="quiet" onPress={handleClose}>
						Close
					</Button>
				</div>
			</Dialog>
		</>
	);
}
