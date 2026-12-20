import { ArrowUp } from "lucide-react";

import type { StoreId } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import { Button, Coin, StepLine } from "@/components/ui";
import {
	phraseCapacityStep,
	phraseCoinStep,
	phraseUpgradeQuestion,
	upgradeWords,
} from "@/components/words";

import type { UpgradeOffer } from "./view";

export interface UpgradeQuestionProps {
	readonly store: StoreId;
	readonly offer: Extract<UpgradeOffer, { kind: "step" }>;
	readonly coins: number;
	readonly isReconnecting: boolean;
	readonly onCancel: () => void;
	readonly onConfirm: (store: StoreId) => void;
}

/**
 * The upgrade's question, in Upgrade's place (#1146): "Upgrade the barn to hold 100 for 150?", with
 * Cancel and Upgrade, and under them the capacity and the coins, now and after. It swaps in at
 * once; Cancel or Escape puts the button back.
 */
export function UpgradeQuestion({
	store,
	offer,
	coins,
	isReconnecting,
	onCancel,
	onConfirm,
}: UpgradeQuestionProps) {
	const question = phraseUpgradeQuestion(store, offer.to, offer.price);
	return (
		<div role="group" aria-label={question.label} className="grid gap-2">
			<p aria-hidden className="text-sm font-bold">
				{question.lead}{" "}
				<span className="inline-flex items-center gap-1 align-bottom whitespace-nowrap tabular-nums">
					<Coin size="sm" />
					{offer.price}?
				</span>
			</p>
			<div className="grid grid-cols-2 gap-2">
				<Button onPress={onCancel}>Cancel</Button>
				<Button
					variant="primary"
					isDisabled={isReconnecting}
					onPress={() => {
						onConfirm(store);
					}}
				>
					<ArrowUp aria-hidden className="size-5" />
					Upgrade
				</Button>
			</div>
			<div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
				<StepLine
					picture={<Sprite id={store} alt="" />}
					heading={upgradeWords.capacity}
					value={`${String(offer.from)} → ${String(offer.to)}`}
					label={phraseCapacityStep(offer.from, offer.to)}
				/>
				<StepLine
					picture={<Coin size="sm" />}
					value={`${String(coins)} → ${String(coins - offer.price)}`}
					label={phraseCoinStep(coins, coins - offer.price)}
				/>
			</div>
		</div>
	);
}
