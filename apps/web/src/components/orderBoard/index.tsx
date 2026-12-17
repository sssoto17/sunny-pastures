"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Sprite } from "@/client/sprites";
import { selectIsReconnecting, selectOrders, selectStorage } from "@/client/store";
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

import { BoardSlip } from "./slip";
import { findSummary, listSlips, type BoardSummary } from "./view";

/**
 * The order board (MUST-04; #1217, decided in #1147): the HUD's Orders tile shows the crate, its
 * badge counting the orders ready to deliver, and opens the board, a dialog over the map, which
 * never moves. Each slot is a slip in its own place, with its goods' have and need, its pay, a bin
 * and Deliver, so a ready order goes in one tap. It reads the predicted farm through the store's
 * selectors and sends `deliver` and `discard` through `act`, so the board changes at once and rolls
 * back if the server refuses (MUST-12). Pattern: a grid of equal slips, every order and its action
 * in view at once. Rejected: master and detail (#914), where a player opened each order to learn
 * whether it could go.
 */
export interface OrderBoardProps {
	/** Shared with the map's order stall, which opens the same board (#950); its own if left out. */
	readonly open?: OpenState;
}

export function OrderBoard({ open }: OrderBoardProps) {
	const { isOpen, onOpenChange } = useOpenState(open);
	// The slot whose discard waits for the player's answer.
	const [discarding, setDiscarding] = useState<number | null>(null);
	// The confirm's number outlives `discarding`, so its title holds while the dialog fades out.
	const [asked, setAsked] = useState(0);
	// The slips, so focus can move to the slip the board acted on: the pressed button is gone once
	// it changes (#612 audit).
	const listRef = useRef<HTMLUListElement>(null);
	// Each delivery springs a fountain of coins from its button (#1054); they fall in 850 ms.
	const [fountains, setFountains] = useState<readonly { id: number; at: ScreenPoint }[]>([]);
	const board = useFarm(selectOrders);
	const storage = useFarm(selectStorage);
	const isReconnecting = useFarm(selectIsReconnecting);
	const act = useFarm((s) => s.act);
	const slips = useMemo(() => listSlips(board, storage), [board, storage]);
	const summary = findSummary(slips);

	const handleOpen = () => {
		onOpenChange(true);
	};
	// Runs `change` and draws it at once, then focuses slot `index`'s slip as it now stands.
	const changeAndFocus = (index: number, change: () => void) => {
		flushSync(change);
		focusSlip(listRef.current, index);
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
	const handleAskDiscard = (index: number) => {
		setAsked(index);
		setDiscarding(index);
	};
	const handleKeep = () => {
		setDiscarding(null);
	};
	const handleConfirm = () => {
		if (discarding === null) return;

		const index = discarding;
		changeAndFocus(index, () => {
			setDiscarding(null);
			act({ type: "discard", slot: index });
		});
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
				{/* Slips by the well's width: one where two can't hold three 44 px goods each, as at 320 px
				    (#1217), two on a phone and three once the well is 36 rem, as on desktop. */}
				<div className="@container">
					<ul
						ref={listRef}
						aria-label="Orders"
						className="grid grid-cols-1 gap-2 @2xs:grid-cols-2 @xl:grid-cols-3"
					>
						{slips.map((slip) => (
							// A slot's place on the board is its identity: slots never move (MUST-04.1).
							<li key={slip.index}>
								<BoardSlip
									slip={slip}
									isReconnecting={isReconnecting}
									onDeliver={handleDeliver}
									onAsk={handleAskDiscard}
								/>
							</li>
						))}
					</ul>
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

/** Focuses slot `index`'s slip in `list`: the slip is the first element of the slot's item. */
function focusSlip(list: HTMLUListElement | null, index: number) {
	const slip = list?.children.item(index)?.firstElementChild;
	if (slip instanceof HTMLElement) slip.focus();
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
