"use client";

import {
	cloneElement,
	useLayoutEffect,
	useRef,
	useState,
	type ReactElement,
	type ReactNode,
} from "react";

import { selectIsReconnecting, selectPlot } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { Popover, RisingGoods } from "@/components/ui";

import { FieldProvider, useField, type HarvestFlight } from "./field";
import { GrowingPopover, TimePill } from "./growing";
import { CropStrip } from "./strip";
import { isRipe, startSweep, stopAtField } from "./sweep";

/** Wraps one plot's button with its taps and gestures, for the map's `renderLot`. */
export type RenderPlot = (index: number, label: string, trigger: ReactElement) => ReactNode;

export interface PlotFieldProps {
	/** Called as a harvest sends the crop flying to Storage, as collected goods do (#1054). */
	readonly onHarvest: (flight: HarvestFlight) => void;
	/** Called as a plot opens its strip or its time left. */
	readonly onOpen?: () => void;
	/** The map, given the function that wraps each plot's button, and what goes on in the field. */
	readonly children: (renderPlot: RenderPlot, use: FieldUse) => ReactNode;
}

/** What the player does in the field, which the onboarding tag follows (#1439). */
export interface FieldUse {
	/** The plot whose crop bubbles are open; null while none is. */
	readonly plantingPlot: number | null;
	/** True during a drag across the field, and while a growing plot's time left is open. */
	readonly isBusy: boolean;
}

/** The plot whose popover is open, and the status it opened for. */
interface OpenPlot {
	readonly index: number;
	readonly status: PlotStatus;
}

type PlotStatus = "empty" | "growing";

/**
 * The field of plots (#1091, admin 14 Dec 2026; ADR-0010, "Interaction"; MUST-01). An empty plot's
 * tap opens a strip of crop bubbles over it; a ripe plot's tap harvests it, with no popover; a
 * growing plot's tap opens its time left, and hovering it shows a time pill. A swipe across ripe
 * plots harvests each, and a drag from a bubble plants each empty plot it passes. Whether a crop can
 * be planted and whether a harvest fits the silo are the sim's dry runs of the very actions sent,
 * one per plot (MUST-12). Pattern: a container over the store, with a render prop the map's
 * `renderLot` calls, so the plots share one field without the map knowing it.
 * Rejected: a popover with text rows and a Plant button per crop (variant A), and a docked tray
 * with Plant all and Harvest all (variant B), in #1070.
 */
export function PlotField({ onHarvest, onOpen, children }: PlotFieldProps) {
	const [isDragging, setIsDragging] = useState(false);
	const [open, setOpen] = useState<OpenPlot | null>(null);
	const isStillOpen = useFarm(
		(s) => open !== null && selectPlot(open.index)(s)?.status === open.status,
	);
	// A crop planted or ripened takes its plot's popover away without closing it. Set during render,
	// as React's docs have it for state that follows a value.
	if (open !== null && !isStillOpen) setOpen(null);

	const handleOpenChange = (plot: OpenPlot, isOpen: boolean) => {
		if (isOpen) onOpen?.();
		setOpen((current) => {
			if (isOpen) return plot;

			// One plot's popover may close after the next one's opened.
			return current?.index === plot.index ? null : current;
		});
	};
	const use: FieldUse = {
		plantingPlot: open?.status === "empty" ? open.index : null,
		isBusy: isDragging || open?.status === "growing",
	};
	return (
		<FieldProvider onHarvest={onHarvest} onDragChange={setIsDragging}>
			{children(
				(index, label, trigger) => (
					<PlotLot
						index={index}
						label={label}
						trigger={trigger}
						onOpenChange={(status, isOpen) => {
							handleOpenChange({ index, status }, isOpen);
						}}
					/>
				),
				use,
			)}
		</FieldProvider>
	);
}

interface PlotLotProps {
	readonly index: number;
	/**
	 * The lot's label ("Plot 1"), which names the popover: "Plant on plot 1" for the strip, "Wheat on
	 * plot 1" for a growing plot.
	 */
	readonly label: string;
	/** The lot's `SpriteButton`. */
	readonly trigger: ReactElement;
	/** Called as the plot's popover opens or closes. */
	readonly onOpenChange: (status: PlotStatus, isOpen: boolean) => void;
}

/** The props of the map's `SpriteButton` a ripe plot sets: its tap harvests, and it can shake. */
interface PlotButtonProps {
	readonly onPress?: () => void;
	readonly motion?: "shake";
	readonly motionKey?: number;
}

/** One plot: its button, what it opens or does by the crop's status, and its harvest's rise. */
function PlotLot({ index, label, trigger, onOpenChange }: PlotLotProps) {
	const status = useFarm((s) => selectPlot(index)(s)?.status ?? null);
	const isReconnecting = useFarm(selectIsReconnecting);
	const { readFarm, harvest, added, shake, onDragChange } = useField();
	const place = useRef<HTMLSpanElement>(null);
	const refocus = useRef(false);
	// A plant or harvest swaps the plot's button for its next status's, so keyboard focus moves to
	// the new one instead of falling to the page (WCAG 2.4.3). Pattern: an effect syncing focus with
	// the DOM the status change left.
	useLayoutEffect(() => {
		if (!refocus.current) return;

		refocus.current = false;
		place.current?.querySelector("button")?.focus();
	}, [status]);
	if (status === null) return trigger;

	const rise = added?.index === index ? added : null;
	return (
		<span
			ref={place}
			className="group relative block"
			// What the plot holds, for the e2e probe that times the prediction (BASE-05).
			data-plot={index}
			data-status={status}
			// A ripe plot's drag is its swipe, so the map doesn't pan under it (#1206).
			{...(status === "ready" ? { "data-keeps-press": "" } : {})}
			onPointerDown={status === "ready" ? stopAtField : undefined}
			onPointerDownCapture={(event) => {
				const farm = readFarm();
				if (farm === null || status !== "ready" || isReconnecting) return;

				startSweep(event, {
					farm,
					isTarget: isRipe,
					step: harvest,
					first: index,
					onStart: () => {
						onDragChange(true);
					},
					onEnd: () => {
						onDragChange(false);
					},
				});
			}}
		>
			{status === "ready" &&
				cloneElement(trigger as ReactElement<PlotButtonProps>, {
					onPress: () => {
						const farm = readFarm();
						if (farm !== null && harvest(farm, index) !== null) refocus.current = true;
					},
					...(shake?.index === index ? { motion: "shake" as const, motionKey: shake.key } : {}),
				})}
			{status === "empty" && (
				// Only the bubbles: the plot just tapped needs no heading, and the strip closes on a tap
				// outside it or Escape, so it has no × either; the name stays for a screen reader (#1139).
				<Popover
					trigger={trigger}
					title={`Plant on ${label.toLowerCase()}`}
					placement="top"
					isHeadingHidden
					onOpenChange={(isOpen) => {
						onOpenChange("empty", isOpen);
					}}
				>
					{(close) => (
						<CropStrip
							index={index}
							onClose={() => {
								refocus.current = true;
								close();
							}}
						/>
					)}
				</Popover>
			)}
			{status === "growing" && (
				<>
					<GrowingPopover
						index={index}
						label={label}
						trigger={trigger}
						onOpenChange={(isOpen) => {
							onOpenChange("growing", isOpen);
						}}
					/>
					<TimePill index={index} />
				</>
			)}
			{/* The crop's picture and "+n", as collected goods rise (#1140, admin 14 Dec 2026). */}
			{rise !== null && (
				<span className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2">
					<RisingGoods key={rise.key} goods={rise.goods} />
				</span>
			)}
		</span>
	);
}
