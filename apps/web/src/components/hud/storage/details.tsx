import { ArrowUp } from "lucide-react";

import type { StoreId } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import { Button, Details, GoodPicture, Note, Price, Reason, StepLine } from "@/components/ui";
import { phraseCapacityStep, upgradeWords } from "@/components/words";

import { UpgradeQuestion } from "./question";
import type { GoodDetails, StoreDetails } from "./view";

/** A good's details (#1146): where it comes from, what it makes or feeds, and what orders ask. */
export function GoodDetailsPanel({ details }: { readonly details: GoodDetails }) {
	const { id, name, count, origin, feeds, makes, orders } = details;
	return (
		<Details
			label={name}
			picture={<GoodPicture id={id} />}
			title={name}
			value={`×${String(count)}`}
			subtitle={origin}
			facts={[
				...(feeds === null ? [] : [{ term: "Feeds", detail: feeds }]),
				...(makes.length === 0
					? []
					: [
							{
								term: "Makes",
								detail: null,
								pictures: makes.map((made) => ({
									key: made.id,
									picture: <GoodPicture id={made.id} size="xs" />,
									name: made.name,
								})),
							},
						]),
				{
					term: "Orders",
					detail:
						orders.tone === "none" ? orders.words : <Note tone={orders.tone}>{orders.words}</Note>,
				},
			]}
		/>
	);
}

export interface StoreDetailsPanelProps {
	readonly details: StoreDetails;
	/** The farm's coins now, for the question's coin line. */
	readonly coins: number;
	readonly isAsking: boolean;
	readonly isReconnecting: boolean;
	readonly onAsk: (store: StoreId) => void;
	readonly onCancel: () => void;
	readonly onConfirm: (store: StoreId) => void;
}

/**
 * A store's details (#1146, C1): its fill, what lands there and one wide Upgrade with its price,
 * the capacity it reaches 6 px under it; or why it can't be bought, or that it is fully upgraded.
 * Upgrade asks in place. Whether it can be bought, and why not, is the sim's (MUST-12).
 */
export function StoreDetailsPanel({
	details,
	coins,
	isAsking,
	isReconnecting,
	onAsk,
	onCancel,
	onConfirm,
}: StoreDetailsPanelProps) {
	const { id, name, value, contents, offer } = details;
	return (
		<Details
			label={name}
			picture={<Sprite id={id} alt="" />}
			title={name}
			value={value}
			subtitle={contents}
		>
			{offer.kind === "max" && <Note tone="done">{upgradeWords.doneLine}</Note>}
			{offer.kind === "step" && isAsking && (
				<UpgradeQuestion
					store={id}
					offer={offer}
					coins={coins}
					isReconnecting={isReconnecting}
					onCancel={onCancel}
					onConfirm={onConfirm}
				/>
			)}
			{offer.kind === "step" && !isAsking && (
				<div className="grid gap-1.5">
					{/* No fill while it can't be bought: a quiet, faded button, the reason under it. */}
					<Button
						variant={offer.reason === null ? "primary" : "quiet"}
						isWide
						isDisabled={offer.reason !== null || isReconnecting}
						onPress={() => {
							onAsk(id);
						}}
					>
						<span className="sr-only">{offer.label}</span>
						<ArrowUp aria-hidden className="size-5" />
						<span aria-hidden>Upgrade</span>
						<Price value={offer.price} isDivided />
					</Button>
					{offer.reason === null ? (
						<span className="justify-self-center">
							<StepLine
								picture={<Sprite id={id} alt="" />}
								heading={upgradeWords.capacity}
								value={`${String(offer.from)} → ${String(offer.to)}`}
								label={phraseCapacityStep(offer.from, offer.to)}
							/>
						</span>
					) : (
						<Reason>{offer.reason}</Reason>
					)}
				</div>
			)}
		</Details>
	);
}
