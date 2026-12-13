"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import { createSim, currentContent, type Action, type FarmState } from "@sunny-pastures/sim";

import { selectIsReconnecting, selectPlot, type FarmStore } from "@/client/store";
import { Button, focusTargetClass, Popover } from "@/components/ui";
import { capitalise, formatTimeLeft, nameGood } from "@/components/words";

/**
 * A plot's status popover (ADR-0010, "tap a lot for a status popover"; MUST-01): an empty plot
 * lists the crops with their seed price and a Plant button each, a growing plot its time left
 * from the store's `now`, and a ready plot a Harvest button. Pattern: a container component over
 * the store's selectors and `act`. Whether a crop can be planted is asked of the shared sim by a
 * dry run of the same `plant` action, so the reason shown is the sim's own sentence and the client
 * never restates a rule (MUST-12). Rejected: re-deriving the lock and price checks here, which
 * would drift from the sim.
 */
export interface PlotPopoverProps {
	readonly store: StoreApi<FarmStore>;
	/** The plot's index, in content order. */
	readonly index: number;
	/** The lot's label ("Plot 1"), which names the popover. */
	readonly label: string;
	/** The lot's `Button`, which opens the popover. */
	readonly trigger: ReactElement;
}

export function PlotPopover({ store, index, label, trigger }: PlotPopoverProps) {
	const isOwned = useStore(store, (s) => selectPlot(index)(s) !== null);
	if (!isOwned) return trigger;

	return (
		<Popover trigger={trigger} label={label}>
			<PlotStatus store={store} index={index} label={label} />
		</Popover>
	);
}

// The client's rules are `currentContent` (the store's `rulesVersion`), so the dry run uses them too.
const sim = createSim(currentContent);
const crops = Object.entries(currentContent.crops).map(([id, crop]) => ({
	id,
	price: crop.seedPrice,
}));

type PlotStatusProps = Omit<PlotPopoverProps, "trigger">;

/** The popover's content: mounted only while it is open, so its state starts fresh each time. */
function PlotStatus({ store, index, label }: PlotStatusProps) {
	const plot = useStore(store, selectPlot(index));
	const farm = useStore(store, (s) => s.predicted);
	const now = useStore(store, (s) => s.now);
	const isReconnecting = useStore(store, selectIsReconnecting);
	const [hasActed, setHasActed] = useState(false);
	const statusRef = useRef<HTMLParagraphElement>(null);
	const status = plot?.status ?? null;

	// The pressed button leaves with the state it acted on, so focus moves to the new status line
	// and a screen reader reads it, instead of falling back to the page.
	useEffect(() => {
		if (hasActed) statusRef.current?.focus();
	}, [hasActed, status]);

	if (plot === null || farm === null) return null;

	const handleAct = (action: Action) => {
		setHasActed(true);
		store.getState().act(action);
	};
	const renderStatus = (text: string) => (
		<p ref={statusRef} tabIndex={-1} className={`font-bold ${focusTargetClass}`}>
			{text}
		</p>
	);

	if (plot.status === "empty") {
		return (
			<>
				{renderStatus(`${label} is empty.`)}
				<ul className="grid gap-2">
					{crops.map(({ id, price }) => (
						<CropOption
							key={id}
							id={id}
							price={price}
							farm={farm}
							index={index}
							isReconnecting={isReconnecting}
							onAct={handleAct}
						/>
					))}
				</ul>
			</>
		);
	}

	const crop = nameGood(plot.crop, 2);
	if (plot.status === "growing") {
		return (
			<>
				{renderStatus(
					`${capitalise(crop)} is growing: ${formatTimeLeft(plot.readyAt - now)} left.`,
				)}
			</>
		);
	}

	return (
		<>
			{renderStatus(`${capitalise(crop)} is ready.`)}
			<Button
				variant="primary"
				isDisabled={isReconnecting}
				onPress={() => {
					handleAct({ type: "harvest", plot: index });
				}}
			>
				Harvest {crop}
			</Button>
		</>
	);
}

interface CropOptionProps {
	readonly id: string;
	/** The seed price, in coins. */
	readonly price: number;
	readonly farm: FarmState;
	readonly index: number;
	readonly isReconnecting: boolean;
	readonly onAct: (action: Action) => void;
}

/** One crop to plant: its seed price and Plant button, disabled with the sim's reason. */
function CropOption({ id, price, farm, index, isReconnecting, onAct }: CropOptionProps) {
	const action: Action = { type: "plant", plot: index, crop: id };
	const tried = sim.apply(farm, action, farm.time);
	return (
		<li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
			<span className="tabular-nums">
				{capitalise(nameGood(id, 2))}: {String(price)} coins
			</span>
			{/* A choice among crops, not the one next action, so it isn't barn red (One Red Rule). */}
			<Button
				isDisabled={!tried.ok || isReconnecting}
				onPress={() => {
					onAct(action);
				}}
			>
				Plant {nameGood(id, 2)}
			</Button>
			{!tried.ok && <p className="col-span-2 text-sm text-muted">{tried.reason}</p>}
		</li>
	);
}
