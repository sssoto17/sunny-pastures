"use client";

import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";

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
	// Each slot's slip, by slot, so focus can move to the slip the board acted on: the pressed button
	// is gone once it changes (#612 audit).
	const slipElements = useRef(new Map<number, HTMLDivElement>());
	// Each delivery springs a fountain of coins from its button (#1054); they fall in 850 ms.
	const [fountains, setFountains] = useState<readonly { id: number; at: ScreenPoint }[]>([]);
	const board = useFarm(selectOrders);
	const storage = useFarm(selectStorage);
	const level = useFarm(selectLevel);
	const isReconnecting = useFarm(selectIsReconnecting);
	const act = useFarm((s) => s.act);
	const slips = useMemo(() => listSlips(board, storage), [board, storage]);
	const summary = findSummary(slips);

	const handleOpenChange = (isNowOpen: boolean) => {
		setAsking(null);
		onOpenChange(isNowOpen);
	};
	// Runs `change` and draws it at once, then focuses slot `index`'s slip as it now stands.
	const changeAndFocus = (index: number, change: () => void) => {
		flushSync(change);
		slipElements.current.get(index)?.focus();
	};
	const handleDeliver = (index: number, at: ScreenPoint) => {
		changeAndFocus(index, () => {
			act({ type: "deliver", slot: index });
		});
		setFountains((current) => [...current, { id: (current.at(-1)?.id ?? 0) + 1, at }]);
	};
	const handleFountainDone = useCallback((id: number) => {
		setFountains((current) => current.filter((fountain) => fountain.id !== id));
	}, []);
	const handleAsk = (index: number) => {
		changeAndFocus(index, () => {
			setAsking(index);
		});
	};
	const handleKeep = () => {
		if (asking === null) return;

		changeAndFocus(asking, () => {
			setAsking(null);
		});
	};
	const handleDiscard = (index: number) => {
		changeAndFocus(index, () => {
			setAsking(null);
			act({ type: "discard", slot: index });
		});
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
				subtitle={<Summary summary={summary} />}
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
									isReconnecting={isReconnecting}
									slipRef={(element) => {
										if (element === null) slipElements.current.delete(slip.index);
										else slipElements.current.set(slip.index, element);
									}}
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
