"use client";

import { cloneElement, useRef, type ReactElement } from "react";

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
import { LotFloat, useHoverCard } from "@/components/lotFloat";
import { Button, Coin, Meter, Popover, Reason } from "@/components/ui";
import {
	capitalise,
	formatTimeLeft,
	nameAnimal,
	nameGood,
	phraseRefusal,
} from "@/components/words";

import { PenBadge, PenHover } from "./badge";
import { Herd, type HerdStage } from "./herd";
import { findFeedMaker } from "./view";

/**
 * A bought pen's popover (ADR-0010, "tap a lot for a status popover"; MUST-02): its animals, the
 * trough as a `Meter`, the next product's time left from the store's `now`, the products waiting,
 * the "Feed" button, named for each pen's animals and product (`words`), and the two upgrades with
 * their next price (MUST-06.3, #862). Waiting products wait in a token over the pen on the map,
 * which one tap collects (#1054), so the popover has no "Collect".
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
	/** Where the map stands its animals and its feed bubble (#1263); null draws none. */
	readonly stage: HerdStage | null;
	/** Opens the panel of the facility with index `facility`, the one that makes the pen's feed. */
	readonly onGoTo: (facility: number) => void;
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

/** The props of the map's `SpriteButton` the pen sets. */
interface PenButtonProps {
	readonly onHoverChange?: (isHovering: boolean) => void;
}

export function PenPopover({ index, label, trigger, stage, onGoTo }: PenPopoverProps) {
	const pen = useFarm(selectPen(index));
	const hover = useHoverCard();
	const lot = useRef<HTMLSpanElement>(null);
	const isFeeding = useRef(false);
	if (pen === null) return trigger;

	// No card opens while the map is dragged (#1206) or a feed is carried (#1263).
	const button = cloneElement(trigger as ReactElement<PenButtonProps>, {
		onHoverChange: (isHovering: boolean) => {
			const isDragging = (lot.current?.closest("[data-dragging]") ?? null) !== null;
			if (!isHovering || !(isDragging || isFeeding.current)) hover.change(isHovering);
		},
	});
	return (
		// The pen's parts and animals: a feed held over them feeds the pen (#1263).
		<div data-pen={index} className="contents">
			<span ref={lot} className="relative block">
				{!hover.isShown && <PenBadge index={index} />}
				<Popover trigger={button} title={label}>
					<PenStatus index={index} pen={pen} />
				</Popover>
				{hover.isShown && (
					<LotFloat anchor={lot} at="badge">
						<PenHover
							index={index}
							label={label}
							isClosing={hover.isClosing}
							onPointerEnter={hover.keep}
							onPointerLeave={hover.leave}
						/>
					</LotFloat>
				)}
			</span>
			{stage !== null && (
				<Herd
					index={index}
					stage={stage}
					onGoToMill={() => {
						const maker = findFeedMaker(index);
						if (maker !== null) onGoTo(maker);
					}}
					// A drag closes the card: it would sit over the animals being fed (admin, 20 Dec).
					onDragChange={(isDragging) => {
						isFeeding.current = isDragging;
						if (isDragging) hover.close();
					}}
				/>
			)}
		</div>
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
	const feedTried = checkAction(farm, feedAction);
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
				{/* The one barn-red button: collecting is the map token's now (#1054). An off button
				    keeps its colour, faded (#1051). */}
				<Button
					variant="primary"
					isDisabled={!feedTried.ok || isReconnecting}
					onPress={() => {
						handleAct(feedAction);
					}}
				>
					Feed
				</Button>
			</div>
			{!feedTried.ok && <Reason>{phraseRefusal(feedTried.refusal)}</Reason>}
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
