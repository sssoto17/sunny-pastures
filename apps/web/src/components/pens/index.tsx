"use client";

import type { ReactElement } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import {
	createSim,
	currentContent,
	findNextUpgrade,
	troughCapacityOf,
	type Action,
	type OwnedPen,
	type PenUpgrade,
} from "@sunny-pastures/sim";

import { selectIsReconnecting, selectPen, type FarmStore } from "@/client/store";
import { Button, Meter, Popover } from "@/components/ui";

import { formatTimeLeft } from "../orderBoard";

/**
 * A bought pen's popover (ADR-0010, "tap a lot for a status popover"; MUST-02): its animals, the
 * trough as a `Meter`, the next product's time left from the store's `now`, the products waiting,
 * the "Feed" and "Collect" buttons, named for each pen's animals and product (`penWords`), and the
 * two upgrades with their next price (MUST-06.3, #862). Waiting products show beside the pen as
 * the map's attention cue (#608).
 * Pattern: a container component over the store's selectors and `act`. Whether a button is off is
 * asked of the shared sim by a dry run of the same action, so the reason shown is the sim's own
 * sentence and the client never restates a rule (MUST-12), as in the plot popover; an upgrade's
 * price comes from the sim's `findNextUpgrade`, the lookup its rules charge by. Rejected: checking
 * the barn and the trough here, which would drift from the sim.
 */
export interface PenPopoverProps {
	readonly store: StoreApi<FarmStore>;
	/** The pen's index, in content order. */
	readonly index: number;
	/** The lot's label ("Chicken pen"), which names the popover. */
	readonly label: string;
	/** The lot's `Button`, which opens the popover. */
	readonly trigger: ReactElement;
}

// The client's rules are `currentContent` (the store's `rulesVersion`), so the dry run uses them too.
const sim = createSim(currentContent);

/** The pen's two upgrades, each a secondary button: feeding and collecting stay the next thing. */
const upgrades = [
	{ type: "upgradeTrough", upgrade: "trough" },
	{ type: "addAnimal", upgrade: "animals" },
] as const satisfies readonly { type: Action["type"]; upgrade: PenUpgrade }[];

/** What a pen's popover calls its animals and its product. */
interface PenWords {
	readonly animal: { readonly one: string; readonly other: string };
	readonly product: { readonly one: string; readonly title: string };
}

/** The current content's pens (`currentContent`), by id; content holds ids only (#859). */
const penWords = {
	chickenPen: {
		animal: { one: "chicken", other: "chickens" },
		product: { one: "egg", title: "Eggs" },
	},
	cowPen: { animal: { one: "cow", other: "cows" }, product: { one: "milk", title: "Milk" } },
} as const satisfies Record<string, PenWords>;

/** A pen's words; a pen with none reads as animals and its product's id, so new content shows. */
function findPenWords(id: string, product: string): PenWords {
	if (isWorded(id)) return penWords[id];

	return { animal: { one: "animal", other: "animals" }, product: { one: product, title: product } };
}

function isWorded(id: string): id is keyof typeof penWords {
	return Object.hasOwn(penWords, id);
}

export function PenPopover({ store, index, label, trigger }: PenPopoverProps) {
	const pen = useStore(store, selectPen(index));
	if (pen === null) return trigger;

	return (
		<Popover trigger={trigger} label={label}>
			<PenStatus store={store} index={index} label={label} pen={pen} />
		</Popover>
	);
}

interface PenStatusProps {
	readonly store: StoreApi<FarmStore>;
	readonly index: number;
	readonly label: string;
	readonly pen: OwnedPen;
}

function PenStatus({ store, index, label, pen }: PenStatusProps) {
	const farm = useStore(store, (s) => s.predicted);
	const now = useStore(store, (s) => s.now);
	const isReconnecting = useStore(store, selectIsReconnecting);
	const rule = currentContent.pens[index];
	if (farm === null || rule === undefined) return null;

	const handleAct = (action: Action) => {
		store.getState().act(action);
	};
	const feedAction: Action = { type: "feed", pen: index };
	const collectAction: Action = { type: "collectProducts", pen: index };
	const feedTried = sim.apply(farm, feedAction, farm.time);
	const collectTried = sim.apply(farm, collectAction, farm.time);
	const { animal, product } = findPenWords(rule.id, rule.product);
	const upgradesTried = upgrades.map(({ type, upgrade }) => {
		const action: Action = { type, pen: index };
		const next = findNextUpgrade(rule, pen, upgrade);
		const label = upgrade === "trough" ? "Larger trough" : `Add a ${animal.one}`;
		const name = next === null ? label : `${label}, ${String(next.price)} coins`;
		return { action, name, tried: sim.apply(farm, action, farm.time) };
	});
	const capacity = troughCapacityOf(pen, rule);
	const nextProduct = findNextReadyAt(pen);
	const waiting = pen.animals.filter((animal) => animal.status === "idle").length;
	// One barn-red button, on the next thing to do: collect the products when there are some, else
	// feed.
	const isFeedNext = !collectTried.ok && feedTried.ok;
	return (
		<>
			<div className="grid gap-0.5">
				<h3 className="text-lg">{label}</h3>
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
						: `Next ${product.one} in ${formatTimeLeft(nextProduct, now)}.`}
				</p>
				<p>
					{product.title} waiting: {String(pen.products)}
				</p>
			</div>
			<div className="flex flex-wrap gap-2">
				<Button
					variant={isFeedNext ? "primary" : "secondary"}
					isDisabled={!feedTried.ok || isReconnecting}
					onPress={() => {
						handleAct(feedAction);
					}}
				>
					Feed
				</Button>
				<Button
					variant={collectTried.ok ? "primary" : "secondary"}
					isDisabled={!collectTried.ok || isReconnecting}
					onPress={() => {
						handleAct(collectAction);
					}}
				>
					Collect {product.title.toLowerCase()}
				</Button>
			</div>
			{!feedTried.ok && <p className="text-sm text-muted">{feedTried.reason}</p>}
			{!collectTried.ok && <p className="text-sm text-muted">{collectTried.reason}</p>}
			<div className="flex flex-wrap gap-2">
				{upgradesTried.map(({ action, name, tried }) => (
					<Button
						key={action.type}
						variant="secondary"
						isDisabled={!tried.ok || isReconnecting}
						onPress={() => {
							handleAct(action);
						}}
					>
						{name}
					</Button>
				))}
			</div>
			{upgradesTried.map(({ action, tried }) =>
				tried.ok ? null : (
					<p key={action.type} className="text-sm text-muted">
						{tried.reason}
					</p>
				),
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
