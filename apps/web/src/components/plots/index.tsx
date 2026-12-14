"use client";

import {
	cloneElement,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ReactElement,
	type ReactNode,
} from "react";

import { currentContent, type Action, type FarmState } from "@sunny-pastures/sim";

import { checkAction } from "@/client/sim";
import { selectPlot } from "@/client/store";
import { useFarm, useFarmPlay } from "@/client/store/context";
import { Button, Coin, focusTargetClass, Popover, Reason, RisingWords } from "@/components/ui";
import { capitalise, nameGood, phraseRefusal } from "@/components/words";

import { FieldProvider, useField, type HarvestFlight } from "./field";
import { GrowingStatus, TimePill } from "./growing";

/** Wraps one plot's button with its taps, for the map's `renderLot`. */
export type RenderPlot = (index: number, label: string, trigger: ReactElement) => ReactNode;

export interface PlotFieldProps {
	/** Called as a harvest sends the crop flying to Storage, as collected goods do (#1054). */
	readonly onHarvest: (flight: HarvestFlight) => void;
	/** The map, given the function that wraps each plot's button. */
	readonly children: (renderPlot: RenderPlot) => ReactNode;
}

/**
 * The field of plots (#1091, admin 14 Dec 2026; ADR-0010, "Interaction"; MUST-01). A ripe plot's
 * tap harvests it, with no popover; a growing plot's tap opens its time left, and hovering it shows
 * a time pill; an empty plot's tap lists the crops with their seed price and a Plant button each.
 * Whether a crop can be planted and whether a harvest fits the silo are the sim's dry runs of the
 * very actions sent (MUST-12), so the reason shown is the sim's own refusal, phrased by `words/`
 * (#1052). Pattern: a container over the store, with a render prop the map's `renderLot` calls, so
 * the plots share one field without the map knowing it. Rejected: re-deriving the lock, price and
 * room checks here, which would drift from the sim.
 */
export function PlotField({ onHarvest, children }: PlotFieldProps) {
	return (
		<FieldProvider onHarvest={onHarvest}>
			{children((index, label, trigger) => (
				<PlotLot index={index} label={label} trigger={trigger} />
			))}
		</FieldProvider>
	);
}

interface PlotLotProps {
	readonly index: number;
	/** The lot's label ("Plot 1"), which names the popover. */
	readonly label: string;
	/** The lot's `SpriteButton`. */
	readonly trigger: ReactElement;
}

/** The props of the map's `SpriteButton` a ripe plot sets: its tap harvests, and it can shake. */
interface PlotButtonProps {
	readonly onPress?: () => void;
	readonly motion?: "shake";
	readonly motionKey?: number;
}

/** One plot: its button, what it opens or does by the crop's status, and its "+n". */
function PlotLot({ index, label, trigger }: PlotLotProps) {
	const status = useFarm((s) => selectPlot(index)(s)?.status ?? null);
	const { readFarm, harvest, added, shake } = useField();
	const place = useRef<HTMLSpanElement>(null);
	const refocus = useRef(false);
	// A harvest swaps the plot's button for its next status's, so keyboard focus moves to the new
	// one instead of falling to the page (WCAG 2.4.3). Pattern: an effect syncing focus with the DOM
	// the status change left.
	useLayoutEffect(() => {
		if (!refocus.current) return;

		refocus.current = false;
		place.current?.querySelector("button")?.focus();
	}, [status]);
	if (status === null) return trigger;

	const words = added?.index === index ? added : null;
	return (
		<span ref={place} className="group relative block">
			{status === "ready" ? (
				cloneElement(trigger as ReactElement<PlotButtonProps>, {
					onPress: () => {
						const farm = readFarm();
						if (farm !== null && harvest(farm, index) !== null) refocus.current = true;
					},
					...(shake?.index === index ? { motion: "shake" as const, motionKey: shake.key } : {}),
				})
			) : (
				<Popover trigger={trigger} title={label} placement="top">
					<PlotStatus index={index} label={label} />
				</Popover>
			)}
			{status === "growing" && <TimePill index={index} />}
			{words !== null && (
				<span className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2">
					<RisingWords key={words.key}>{words.words}</RisingWords>
				</span>
			)}
		</span>
	);
}

const crops = Object.entries(currentContent.crops).map(([id, crop]) => ({
	id,
	price: crop.seedPrice,
}));

type PlotStatusProps = Omit<PlotLotProps, "trigger">;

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

	if (plot.status === "growing") {
		return (
			<>
				{renderStatus(`${capitalise(nameGood(plot.crop, 2))} is growing.`)}
				<GrowingStatus index={index} />
			</>
		);
	}

	// A ripe plot's tap harvests it, so it opens no popover.
	return null;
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
