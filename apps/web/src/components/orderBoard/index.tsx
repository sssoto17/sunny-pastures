"use client";

import { useCallback, useMemo, useState } from "react";

import type { OrderSlot } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import {
	selectIsReconnecting,
	selectOrders,
	selectStorage,
	type FarmStorage,
} from "@/client/store";
import { useFarm } from "@/client/store/context";
import {
	Button,
	CoinFountain,
	Dialog,
	SheetDialog,
	TileButton,
	useOpenState,
	type OpenState,
	type ScreenPoint,
} from "@/components/ui";
import { phraseOrderWait, phraseReadyOrders } from "@/components/words";

import { OrderDetail } from "./detail";
import { countDeliverable } from "./goods";
import { OrderTile } from "./tile";
import { findSummary, listSlips, type BoardSummary } from "./view";

/**
 * The order board (MUST-04; ADR-0010): an "Orders" HUD tile (#911) showing the crate (#1147), its
 * badge counting the orders the farm can deliver, that opens the board (#914). The board is a sheet
 * dialog over the map, its header summing up the ready orders (#1147), with a grid of slot tiles, each showing only the goods its order asks for, and a side panel with the picked
 * order's counts, pay, Deliver and Discard. Discarding, from the panel or a tile's ×, asks first.
 * It reads the predicted farm through the store's selectors and sends `deliver` and `discard`
 * through `act`, so the board changes at once and rolls back if the server refuses (MUST-12).
 * Pattern: master and detail in one modal, as a game's order board is; rejected: a list with every
 * order's detail inline (#606), which the admin found too busy for a grid of more slots.
 */
export interface OrderBoardProps {
	/** Shared with the map's order stall, which opens the same board (#950); its own if left out. */
	readonly open?: OpenState;
}

export function OrderBoard({ open }: OrderBoardProps) {
	const { isOpen, onOpenChange } = useOpenState(open);
	// The slot the player picked; null until they pick, so the board opens on the next order.
	const [picked, setPicked] = useState<number | null>(null);
	// The slot whose discard waits for the player's answer.
	const [discarding, setDiscarding] = useState<number | null>(null);
	// The confirm's number outlives `discarding`, so its title holds while the dialog fades out.
	const [asked, setAsked] = useState(0);
	const [isFocusDue, setIsFocusDue] = useState(false);
	// Each delivery springs a fountain of coins from its button (#1054); they fall in 850 ms.
	const [fountains, setFountains] = useState<readonly { id: number; at: ScreenPoint }[]>([]);
	const board = useFarm(selectOrders);
	const storage = useFarm(selectStorage);
	const isReconnecting = useFarm(selectIsReconnecting);
	const act = useFarm((s) => s.act);
	const slips = useMemo(() => listSlips(board, storage), [board, storage]);
	const summary = findSummary(slips);
	const selected = picked ?? pickFirst(board, storage);
	const slot = board[selected];

	const handleOpen = () => {
		onOpenChange(true);
	};
	const handleFocused = useCallback(() => {
		setIsFocusDue(false);
	}, []);
	const handleDeliver = (index: number, at: ScreenPoint) => {
		setPicked(index);
		setIsFocusDue(true);
		act({ type: "deliver", slot: index });
		setFountains((current) => [...current, { id: (current.at(-1)?.id ?? 0) + 1, at }]);
	};
	const handleFountainDone = useCallback((id: number) => {
		setFountains((current) => current.filter((fountain) => fountain.id !== id));
	}, []);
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
		act({ type: "discard", slot: discarding });
	};

	return (
		<>
			<TileButton
				label="Orders"
				icon={<Sprite id="veggieCrate" alt="" className="size-11 object-contain" />}
				attention={findAttention(summary)}
				onPress={handleOpen}
			/>
			{fountains.map(({ id, at }) => (
				<CoinFountain
					key={id}
					at={at}
					onDone={() => {
						handleFountainDone(id);
					}}
				/>
			))}
			<SheetDialog
				title="Orders"
				subtitle={<Summary summary={summary} />}
				picture={<Sprite id="veggieCrate" alt="" />}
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

/** The Orders tile's badge: the orders ready to deliver, or none. */
function findAttention(summary: BoardSummary) {
	return summary.kind === "ready" ? { count: summary.count, words: "to deliver" } : null;
}

/** The header's summary; only "Next order in" reads the clock, so only it redraws each second. */
function Summary({ summary }: { readonly summary: BoardSummary }) {
	if (summary.kind === "next") return <NextOrder refillAt={summary.refillAt} />;

	return phraseReadyOrders(summary.kind === "ready" ? summary.count : 0);
}

/** A clock leaf (ADR-0010, section 4): the time to the soonest refill when every slot waits. */
function NextOrder({ refillAt }: { readonly refillAt: number }) {
	const now = useFarm((s) => s.now);
	return phraseOrderWait("next", refillAt - now);
}
