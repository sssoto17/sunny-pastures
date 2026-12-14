"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";

import { currentContent, type Action, type FarmState } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { selectPlot } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { Button, Coin, focusTargetClass, Popover, Reason } from "@/components/ui";
import { capitalise, nameGood, phraseRefusal } from "@/components/words";

import { GrowingStatus, TimePill } from "./growing";

/**
 * A plot's status popover (ADR-0010, "tap a lot for a status popover"; MUST-01): an empty plot
 * lists the crops with their seed price and a Plant button each, a growing plot its time left
 * on a Meter, with a time pill on hover (#1091), and a ready plot a Harvest button. Pattern: a container component over
 * the store's selectors and `act`. Whether a crop can be planted is asked of the shared sim by a
 * dry run of the same `plant` action, so the reason shown is the sim's own refusal, phrased by
 * `words/` (#1052), and the client never restates a rule (MUST-12). Rejected: re-deriving the lock
 * and price checks here, which would drift from the sim.
 */
export interface PlotPopoverProps {
	/** The plot's index, in content order. */
	readonly index: number;
	/** The lot's label ("Plot 1"), which names the popover. */
	readonly label: string;
	/** The lot's `Button`, which opens the popover. */
	readonly trigger: ReactElement;
}

export function PlotPopover({ index, label, trigger }: PlotPopoverProps) {
	const status = useFarm((s) => selectPlot(index)(s)?.status ?? null);
	if (status === null) return trigger;

	return (
		<span className="group relative block">
			<Popover trigger={trigger} title={label} placement="top">
				<PlotStatus index={index} label={label} />
			</Popover>
			{status === "growing" && <TimePill index={index} />}
		</span>
	);
}

const crops = Object.entries(currentContent.crops).map(([id, crop]) => ({
	id,
	price: crop.seedPrice,
}));

type PlotStatusProps = Omit<PlotPopoverProps, "trigger">;

/** The popover's content: mounted only while it is open, so its state starts fresh each time. */
function PlotStatus({ index, label }: PlotStatusProps) {
	const plot = useFarm(selectPlot(index));
	const { farm, isReconnecting, act } = useFarmPlay();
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
		act(action);
	};
	const renderStatus = (text: string) => (
		<p ref={statusRef} tabIndex={-1} className={focusTargetClass}>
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
				{renderStatus(`${capitalise(crop)} is growing.`)}
				<GrowingStatus index={index} />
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
	const tried = checkAction(farm, action);
	return (
		<li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
			<span className="tabular-nums">
				{capitalise(nameGood(id, 2))}: <Coin size="sm" /> {String(price)} coins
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
			{!tried.ok && <Reason>{phraseRefusal(tried.refusal)}</Reason>}
		</li>
	);
}
