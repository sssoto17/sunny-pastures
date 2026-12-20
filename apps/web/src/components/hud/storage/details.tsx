import { ArrowUp } from "lucide-react";

import type { StoreId } from "@sunny-pastures/sim";

import { Sprite } from "@/client/sprites";
import { Button, Coin, GoodPicture, Note, Panel, Reason, StepLine } from "@/components/ui";
import { phraseCapacityStep, upgradeWords } from "@/components/words";

import { UpgradeQuestion } from "./question";
import type { GoodDetails, StoreDetails } from "./view";

/** A good's details (#1146): where it comes from, what it makes or feeds, and what orders ask. */
export function GoodDetailsPanel({ details }: { readonly details: GoodDetails }) {
	const { id, name, count, origin, feeds, makes, orders } = details;
	return (
		<Panel label={name}>
			<div className="flex items-center gap-3 @xl:grid @xl:justify-items-start">
				<GoodPicture id={id} />
				<div className="grid gap-0.5">
					<h4 className="font-display text-lg leading-tight font-semibold">
						{name} <span className="tabular-nums">×{count}</span>
					</h4>
					<p className="text-sm text-muted">{origin}</p>
				</div>
			</div>
			<dl className="grid grid-cols-2 items-center gap-x-3 gap-y-1 text-sm @xl:grid-cols-1">
				{feeds !== null && (
					<>
						<dt className="font-bold">Feeds</dt>
						<dd>{feeds}</dd>
					</>
				)}
				{makes.length > 0 && (
					<>
						<dt className="font-bold">Makes</dt>
						<dd className="flex flex-wrap gap-x-2.5 gap-y-0.5">
							{makes.map((made) => (
								<span key={made.id} className="inline-flex items-center gap-1 whitespace-nowrap">
									<GoodPicture id={made.id} size="xs" />
									{made.name}
								</span>
							))}
						</dd>
					</>
				)}
				<dt className="font-bold">Orders</dt>
				<dd>
					{orders.tone === "none" ? orders.words : <Note tone={orders.tone}>{orders.words}</Note>}
				</dd>
			</dl>
		</Panel>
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
		<Panel label={name}>
			<div className="flex items-center gap-3 @xl:grid @xl:justify-items-start">
				<Sprite id={id} alt="" className="size-12 object-contain" />
				<div className="grid gap-0.5">
					<h4 className="font-display text-lg leading-tight font-semibold">
						{name} <span className="tabular-nums">{value}</span>
					</h4>
					<p className="text-sm text-muted">{contents}</p>
				</div>
			</div>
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
						<span aria-hidden className="h-5 w-px bg-current opacity-35" />
						<span aria-hidden className="inline-flex items-center gap-1 tabular-nums">
							<Coin size="sm" />
							{offer.price}
						</span>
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
		</Panel>
	);
}
