import type { StoreId } from "@sunny-pastures/sim";

import { Button, Note } from "@/components/ui";
import { phraseUpgradeQuestion } from "@/components/words";

export interface UpgradeQuestionProps {
	readonly store: StoreId;
	readonly isDisabled: boolean;
	readonly onCancel: () => void;
	readonly onConfirm: (store: StoreId) => void;
}

/**
 * The upgrade's question, in Upgrade's place (#1146): "Upgrade the barn?", with Cancel and Upgrade.
 * It says no price, no new capacity and no coins left: the button it replaces showed the price, and
 * the capacity line stays under it (admin, 28 Dec 2026). It swaps in at once; Cancel or Escape puts
 * the button back.
 */
export function UpgradeQuestion({ store, isDisabled, onCancel, onConfirm }: UpgradeQuestionProps) {
	const question = phraseUpgradeQuestion(store);
	return (
		<div role="group" aria-label={question} className="grid gap-2">
			<p aria-hidden className="justify-self-center">
				<Note tone="plain">{question}</Note>
			</p>
			<div className="grid grid-cols-2 gap-2">
				<Button onPress={onCancel}>Cancel</Button>
				<Button
					variant="primary"
					isDisabled={isDisabled}
					onPress={() => {
						onConfirm(store);
					}}
				>
					Upgrade
				</Button>
			</div>
		</div>
	);
}
