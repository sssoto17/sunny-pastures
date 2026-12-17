"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useRef, type Ref } from "react";
import type { PressEvent } from "react-aria-components";

import { useFarm } from "@/client/store/context";
import { Button, GoodCount, IconButton, OrderSlip, type ScreenPoint } from "@/components/ui";
import { phraseOrderWait } from "@/components/words";

import type { Slip } from "./view";

export interface BoardSlipProps {
	readonly slip: Slip;
	/** True while this slip asks whether to discard its order. */
	readonly isAsking: boolean;
	/** How long a discarded slot waits for its next order, in ms: the Level's (MUST-04.5). */
	readonly discardWait: number;
	/** True once the board acted on this slip: it takes focus, since its pressed button is gone. */
	readonly isFocusDue: boolean;
	readonly isReconnecting: boolean;
	readonly onFocused: () => void;
	readonly onDeliver: (index: number, at: ScreenPoint) => void;
	readonly onAsk: (index: number) => void;
	readonly onDiscard: (index: number) => void;
	readonly onKeep: () => void;
}

/**
 * One slot of the board (#1217, decided in #1147): an order with its goods, pay, bin and Deliver;
 * the discard question in its place, with Discard where the bin was and Keep it where Deliver was,
 * so a double tap on the bin discards nothing; or the wait for the slot's next order.
 */
export function BoardSlip({
	slip,
	isAsking,
	discardWait,
	isFocusDue,
	isReconnecting,
	onFocused,
	onDeliver,
	onAsk,
	onDiscard,
	onKeep,
}: BoardSlipProps) {
	const ref = useRef<HTMLDivElement>(null);
	const number = String(slip.index + 1);

	useEffect(() => {
		if (!isFocusDue) return;

		ref.current?.focus();
		onFocused();
	}, [isFocusDue, onFocused]);

	if (slip.kind === "waiting") {
		return <WaitingSlip ref={ref} refillAt={slip.refillAt} number={number} />;
	}

	const { index } = slip;
	if (isAsking) {
		return (
			<OrderSlip
				ref={ref}
				tone="asking"
				label={`Discard order ${number}?`}
				title="Discard order?"
				words={phraseOrderWait("discard", discardWait)}
				actions={
					<>
						<Button
							variant="danger"
							isDisabled={isReconnecting}
							onPress={() => {
								onDiscard(index);
							}}
						>
							Discard
						</Button>
						<Button onPress={onKeep}>Keep it</Button>
					</>
				}
			/>
		);
	}

	const handleDeliver = (event: PressEvent) => {
		const box = event.target.getBoundingClientRect();
		onDeliver(index, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
	};
	return (
		<OrderSlip
			ref={ref}
			tone={slip.isReady ? "ready" : "short"}
			label={slip.label}
			goods={slip.goods.map((good) => (
				<GoodCount
					key={good.good}
					id={good.good}
					have={good.have}
					need={good.need}
					isMet={good.isMet}
					tip={good.tip}
					label={good.label}
				/>
			))}
			pay={{
				coins: slip.coins,
				xp: slip.xp,
				words: `Pays ${String(slip.coins)} coins and ${String(slip.xp)} XP`,
			}}
			foot={
				<>
					<IconButton
						label={`Discard order ${number}`}
						isDisabled={isReconnecting}
						onPress={() => {
							onAsk(index);
						}}
					>
						<Trash2 aria-hidden className="size-4.5" />
					</IconButton>
					{/* Every ready order's Deliver is barn red: each is an equal choice (DESIGN.md, the
					    One Red Rule's exception); a short one's is switched off, with no fill. */}
					<Button
						variant={slip.isReady ? "primary" : "quiet"}
						isDisabled={!slip.isReady || isReconnecting}
						onPress={handleDeliver}
					>
						Deliver
					</Button>
				</>
			}
		/>
	);
}

interface WaitingSlipProps {
	readonly ref: Ref<HTMLDivElement>;
	readonly refillAt: number;
	readonly number: string;
}

/**
 * Only a waiting slot subscribes to the clock, so the rest of the board doesn't redraw every
 * second (ADR-0010, section 4: components subscribe to the slice they show).
 */
function WaitingSlip({ ref, refillAt, number }: WaitingSlipProps) {
	const now = useFarm((s) => s.now);
	const words = phraseOrderWait("new", refillAt - now);
	return <OrderSlip ref={ref} tone="waiting" label={`Order ${number}: ${words}`} words={words} />;
}
