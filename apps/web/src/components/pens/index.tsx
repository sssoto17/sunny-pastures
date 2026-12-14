"use client";

import type { ReactElement } from "react";

import {
	currentContent,
	findNextUpgrade,
	troughCapacityOf,
	type Action,
	type OwnedPen,
	type PenUpgrade,
} from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { selectPen } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { Button, Coin, Meter, Popover, Reason } from "@/components/ui";
import {
	capitalise,
	formatTimeLeft,
	nameAnimal,
	nameGood,
	phraseRefusal,
} from "@/components/words";

/**
 * A bought pen's popover (ADR-0010, "tap a lot for a status popover"; MUST-02): its animals, the
 * trough as a `Meter`, the next product's time left from the store's `now`, the products waiting,
 * the "Feed" and "Collect" buttons, named for each pen's animals and product (`words`), and the
 * two upgrades with their next price (MUST-06.3, #862). Waiting products show beside the pen as
 * the map's attention cue (#608).
 * Pattern: a container component over the store's selectors and `act`. Whether a button is off is
 * asked of the shared sim by a dry run of the same action, so the reason shown is the sim's own
 * sentence and the client never restates a rule (MUST-12), as in the plot popover; an upgrade's
 * price comes from the sim's `findNextUpgrade`, the lookup its rules charge by. Rejected: checking
 * the barn and the trough here, which would drift from the sim.
 */
export interface PenPopoverProps {
	/** The pen's index, in content order. */
	readonly index: number;
	/** The lot's label ("Chicken pen"), which names the popover. */
	readonly label: string;
	/** The lot's `Button`, which opens the popover. */
	readonly trigger: ReactElement;
}

/** The pen's two upgrades, each a secondary button: feeding and collecting stay the next thing. */
const upgrades = [
	{ type: "upgradeTrough", upgrade: "trough" },
	{ type: "addAnimal", upgrade: "animals" },
] as const satisfies readonly { type: Action["type"]; upgrade: PenUpgrade }[];

/** A pen's animals and its product, one and many, as `words` names them (#1015). */
function findPenWords(id: string, product: string) {
	return {
		animal: { one: nameAnimal(id, 1), other: nameAnimal(id, 2) },
		product: { one: nameGood(product, 1), title: capitalise(nameGood(product, 2)) },
	};
}

export function PenPopover({ index, label, trigger }: PenPopoverProps) {
	const pen = useFarm(selectPen(index));
	if (pen === null) return trigger;

	return (
		<Popover trigger={trigger} title={label}>
			<PenStatus index={index} pen={pen} />
		</Popover>
	);
}

interface PenStatusProps {
	readonly index: number;
	readonly pen: OwnedPen;
}

function PenStatus({ index, pen }: PenStatusProps) {
	const { farm, now, isReconnecting, act } = useFarmPlay();
	const rule = currentContent.pens[index];
	if (farm === null || rule === undefined) return null;

	const handleAct = (action: Action) => {
		act(action);
	};
	const feedAction: Action = { type: "feed", pen: index };
	const collectAction: Action = { type: "collectProducts", pen: index };
	const feedTried = checkAction(farm, feedAction);
	const collectTried = checkAction(farm, collectAction);
	const { animal, product } = findPenWords(rule.id, rule.product);
	const upgradesTried = upgrades.map(({ type, upgrade }) => {
		const action: Action = { type, pen: index };
		const next = findNextUpgrade(rule, pen, upgrade);
		const offer = upgrade === "trough" ? "Larger trough" : `Add a ${animal.one}`;
		const price = next === null ? null : next.price;
		return { action, offer, price, tried: checkAction(farm, action) };
	});
	const capacity = troughCapacityOf(pen, rule);
	const nextProduct = findNextReadyAt(pen);
	const waiting = pen.animals.filter((animal) => animal.status === "idle").length;
	// One barn-red button, on the next thing to do: collect the products when there are some, else
	// feed. Chosen from the pen, not from whether the action is allowed, so an off button keeps its
	// colour, faded (#1051).
	const isCollectNext = pen.products > 0;
	return (
		<>
			<div className="grid gap-0.5">
				<p className="text-sm text-muted tabular-nums">
					{String(pen.animals.length)} {pen.animals.length === 1 ? animal.one : animal.other},{" "}
					{String(waiting)} waiting for feed
				</p>
			</div>
			<Meter
				label="Trough"
				value={pen.trough}
				max={capacity}
				valueLabel={`${String(pen.trough)} of ${String(capacity)} portions`}
			/>
			<div className="grid gap-0.5 text-sm tabular-nums">
				<p>
					{nextProduct === null
						? `No ${product.one} is coming.`
						: `Next ${product.one} in ${formatTimeLeft(nextProduct - now)}.`}
				</p>
				<p>
					{product.title} waiting: {String(pen.products)}
				</p>
			</div>
			<div className="flex flex-wrap gap-2">
				<Button
					variant={isCollectNext ? "secondary" : "primary"}
					isDisabled={!feedTried.ok || isReconnecting}
					onPress={() => {
						handleAct(feedAction);
					}}
				>
					Feed
				</Button>
				<Button
					variant={isCollectNext ? "primary" : "secondary"}
					isDisabled={!collectTried.ok || isReconnecting}
					onPress={() => {
						handleAct(collectAction);
					}}
				>
					Collect {product.title.toLowerCase()}
				</Button>
			</div>
			{!feedTried.ok && <Reason>{phraseRefusal(feedTried.refusal)}</Reason>}
			{!collectTried.ok && <Reason>{phraseRefusal(collectTried.refusal)}</Reason>}
			<div className="flex flex-wrap gap-2">
				{upgradesTried.map(({ action, offer, price, tried }) => (
					<Button
						key={action.type}
						variant="secondary"
						isDisabled={!tried.ok || isReconnecting}
						onPress={() => {
							handleAct(action);
						}}
					>
						{price === null ? (
							offer
						) : (
							<>
								{offer}, <Coin size="sm" /> {String(price)} coins
							</>
						)}
					</Button>
				))}
			</div>
			{upgradesTried.map(({ action, tried }) =>
				tried.ok ? null : <Reason key={action.type}>{phraseRefusal(tried.refusal)}</Reason>,
			)}
		</>
	);
}

/** The soonest time an animal produces, in ms; null when none is producing. */
function findNextReadyAt(pen: OwnedPen): number | null {
	const times = pen.animals.flatMap((animal) =>
		animal.status === "producing" ? [animal.readyAt] : [],
	);
	return times.length === 0 ? null : Math.min(...times);
}
