"use client";

import { Trash2 } from "lucide-react";
import type { PressEvent } from "react-aria-components";

import { useFarm } from "@/client/store/context";
import { Button, GoodCount, IconButton, OrderSlip, type ScreenPoint } from "@/components/ui";
import { phraseOrderWait, phrasePay } from "@/components/words";

import type { Slip } from "./view";

export interface BoardSlipProps {
	readonly slip: Slip;
	readonly isReconnecting: boolean;
	readonly onDeliver: (index: number, at: ScreenPoint) => void;
	readonly onAsk: (index: number) => void;
}

/**
 * One slot of the board (#1217, decided in #1147): an order with its goods, pay, bin and Deliver,
 * or the wait for the slot's next order.
 */
export function BoardSlip({ slip, isReconnecting, onDeliver, onAsk }: BoardSlipProps) {
	const number = String(slip.index + 1);

	if (slip.kind === "waiting") {
		return <WaitingSlip refillAt={slip.refillAt} number={number} />;
	}

	const { index } = slip;
	const handleDeliver = (event: PressEvent) => {
		const box = event.target.getBoundingClientRect();
		onDeliver(index, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
	};
	return (
		<OrderSlip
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
				words: phrasePay(slip.coins, slip.xp),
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
	readonly refillAt: number;
	readonly number: string;
}

/**
 * Only a waiting slot subscribes to the clock, so the rest of the board doesn't redraw every
 * second (ADR-0010, section 4: components subscribe to the slice they show).
 */
function WaitingSlip({ refillAt, number }: WaitingSlipProps) {
	const now = useFarm((s) => s.now);
	// A fixed name, so a screen reader doesn't read the focused slip's countdown every second.
	return (
		<OrderSlip
			tone="waiting"
			label={`Order ${number}, waiting`}
			words={phraseOrderWait("new", refillAt - now)}
		/>
	);
}
