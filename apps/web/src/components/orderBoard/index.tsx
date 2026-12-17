"use client";

import { useCallback, useMemo, useState, type KeyboardEvent } from "react";

import { Sprite } from "@/client/sprites";
import { selectIsReconnecting, selectLevel, selectOrders, selectStorage } from "@/client/store";
import { useFarm } from "@/client/store/context";
import {
	CoinFountain,
	SheetDialog,
	TileButton,
	useOpenState,
	type OpenState,
	type ScreenPoint,
} from "@/components/ui";
import { phraseOrderWait, phraseReadyOrders } from "@/components/words";

import { BoardSlip } from "./slip";
import { findDiscardWait, findSummary, listSlips, type BoardSummary } from "./view";

/**
 * The order board (MUST-04; #1217, decided in #1147): the HUD's Orders tile shows the crate, its
 * badge counting the orders ready to deliver, and opens the board, a dialog over the map, which
 * never moves. Each slot is a slip in its own place, with its goods' have and need, its pay, a bin
 * and Deliver, so a ready order goes in one tap; the bin turns the slip into the discard question.
 * It reads the predicted farm through the store's selectors and sends `deliver` and `discard`
 * through `act`, so the board changes at once and rolls back if the server refuses (MUST-12).
 * Pattern: a grid of equal slips, every order and its action in view at once. Rejected: master and
 * detail (#914), where a player opened each order to learn whether it could go.
 */
export interface OrderBoardProps {
	/** Shared with the map's order stall, which opens the same board (#950); its own if left out. */
	readonly open?: OpenState;
}

export function OrderBoard({ open }: OrderBoardProps) {
	const { isOpen, onOpenChange } = useOpenState(open);
	// The slip whose discard waits for the player's answer.
	const [asking, setAsking] = useState<number | null>(null);
	// The slip the board acted on, which takes focus once the pressed button is gone.
	const [focusDue, setFocusDue] = useState<number | null>(null);
	// Each delivery springs a fountain of coins from its button (#1054); they fall in 850 ms.
	const [fountains, setFountains] = useState<readonly { id: number; at: ScreenPoint }[]>([]);
	const board = useFarm(selectOrders);
	const storage = useFarm(selectStorage);
	const level = useFarm(selectLevel);
	const isReconnecting = useFarm(selectIsReconnecting);
	const act = useFarm((s) => s.act);
	const slips = useMemo(() => listSlips(board, storage), [board, storage]);
	const summary = findSummary(slips);
	// Only "Next order in" reads the clock, so the board redraws each second only while every slot
	// waits (ADR-0010, section 4: components subscribe to the slice they show).
	const now = useFarm((s) => (summary.kind === "next" ? s.now : 0));

	const handleOpenChange = (isNowOpen: boolean) => {
		setAsking(null);
		onOpenChange(isNowOpen);
	};
	const handleFocused = useCallback(() => {
		setFocusDue(null);
	}, []);
	const handleDeliver = (index: number, at: ScreenPoint) => {
		setFocusDue(index);
		act({ type: "deliver", slot: index });
		setFountains((current) => [...current, { id: (current.at(-1)?.id ?? 0) + 1, at }]);
	};
	const handleFountainDone = useCallback((id: number) => {
		setFountains((current) => current.filter((fountain) => fountain.id !== id));
	}, []);
	const handleAsk = (index: number) => {
		setAsking(index);
		setFocusDue(index);
	};
	const handleKeep = () => {
		setFocusDue(asking);
		setAsking(null);
	};
	const handleDiscard = (index: number) => {
		setAsking(null);
		setFocusDue(index);
		act({ type: "discard", slot: index });
	};
	// Escape answers the question first, as Keep it, and only then closes the board (#1147).
	const handleKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || asking === null) return;

		event.stopPropagation();
		handleKeep();
	};

	return (
		<>
			<TileButton
				label="Orders"
				icon={<Sprite id="veggieCrate" alt="" className="size-11 object-contain" />}
				attention={summary.kind === "ready" ? { count: summary.count, words: "to deliver" } : null}
				onPress={() => {
					handleOpenChange(true);
				}}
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
				subtitle={phraseSummary(summary, now)}
				picture={<Sprite id="veggieCrate" alt="" />}
				isOpen={isOpen}
				onOpenChange={handleOpenChange}
			>
				{/* The well's keys: Escape on the question keeps the order before it closes the board. */}
				<div onKeyDown={handleKeyDown}>
					<ul aria-label="Orders" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
						{slips.map((slip) => (
							// A slot's place on the board is its identity: slots never move (MUST-04.1).
							<li key={slip.index}>
								<BoardSlip
									slip={slip}
									isAsking={asking === slip.index}
									discardWait={findDiscardWait(level ?? 1)}
									isFocusDue={focusDue === slip.index}
									isReconnecting={isReconnecting}
									onFocused={handleFocused}
									onDeliver={handleDeliver}
									onAsk={handleAsk}
									onDiscard={handleDiscard}
									onKeep={handleKeep}
								/>
							</li>
						))}
					</ul>
				</div>
			</SheetDialog>
		</>
	);
}

/** The header's summary in words: "2 ready to deliver", "None ready yet" or "Next order in 34 s". */
function phraseSummary(summary: BoardSummary, now: number): string {
	if (summary.kind === "next") return phraseOrderWait("next", summary.refillAt - now);

	return phraseReadyOrders(summary.kind === "ready" ? summary.count : 0);
}
