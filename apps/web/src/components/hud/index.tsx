"use client";

import type { ReactNode } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import { selectCoins, selectLevelProgress, selectStorage, type FarmStore } from "@/client/store";
import { Panel } from "@/components/ui";

import { CoinMeter, LevelMeter } from "./meters";
import { useRefusalToasts } from "./refusals";
import { StorageButton, StorageMeters } from "./storage";

/**
 * The HUD (ADR-0010; #600): the farm's coins, its Level with the XP toward the next one, and how
 * full the silo and the barn are, each read from the store through its selector so the clock tick
 * redraws only what changed. It also shows each refusal as a toast. It is the player's own board
 * over the map (#612). The Level and the coins are meters of their own, pinned to the top edge
 * (#907): side by side on a phone, the Level over the card in the top left corner and the coins in
 * the top right from 640 px. Its z-index is under the dialogs' scrim (z-50), so a dialog covers it.
 */
export interface HudProps {
	readonly store: StoreApi<FarmStore>;
	/** More buttons beside "Storage": the game puts the order board's here (#606). */
	readonly actions?: ReactNode;
	/**
	 * A notice under the card, inside the box the HUD publishes, so the map keeps keyboard-focused
	 * lots clear of it too (WCAG 2.4.11): the game puts the away summary here (#867).
	 */
	readonly notice?: ReactNode;
}

export function Hud({ store, actions, notice }: HudProps) {
	const coins = useStore(store, selectCoins);
	const progress = useStore(store, selectLevelProgress);
	const storage = useStore(store, selectStorage);
	useRefusalToasts(store);

	if (coins === null || progress === null || storage === null) return null;

	return (
		<section
			aria-label="Farm status"
			className="pointer-events-none fixed inset-x-0 top-0 z-40 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4"
		>
			{/* The measured box (publishInset): on a phone the meters' row and the card, across the
			    top; from 640 px the Level and the card in the corner, since the coins leave the flow.
			    On a short screen (a phone on its side, 400% zoom) it scrolls rather than hiding its
			    buttons below the fold (WCAG 1.4.10); taller, it shows its shadow unclipped. */}
			<div
				ref={publishInset}
				className="pointer-events-auto grid grid-cols-[minmax(0,1fr)_auto] gap-3 sm:w-80 sm:grid-cols-1 [@media(max-height:32rem)]:max-h-[calc(100dvh-1.5rem)] [@media(max-height:32rem)]:overflow-y-auto [@media(max-height:32rem)]:overscroll-contain"
			>
				<div className="min-w-0">
					<LevelMeter progress={progress} />
				</div>
				<div className="sm:fixed sm:top-4 sm:right-4">
					<CoinMeter coins={coins} />
				</div>
				<div className="col-span-2 sm:col-span-1">
					<Panel label="Storage and orders">
						<StorageMeters storage={storage} />
						<div className="flex flex-wrap items-center gap-2">
							<StorageButton storage={storage} />
							{actions}
						</div>
						{/* MUST-09.3: the farm belongs to the browser's anonymous user until email linking
						    (SHOULD-04) exists, so this names only what is true now. */}
						<p className="text-sm text-muted">
							Your farm is saved in this browser only, so clearing its data or using another browser
							starts a new farm.
						</p>
					</Panel>
				</div>
				{/* The away summary (#867), under the card and inside the measured box; empty:hidden keeps
				    the grid's gap away while there is nothing to show. */}
				<div className="col-span-2 empty:hidden sm:col-span-1">{notice}</div>
			</div>
		</section>
	);
}

/**
 * Publishes the box the HUD covers on the root as `--hud-inset-top` or `--hud-inset-left`, in px,
 * so the map centres the farm and keyboard-focused lots in what is left (#612; WCAG 2.4.11). A
 * strip across the top insets the top; a corner card, beside the farm, insets the left. A ref
 * callback, so it measures as the HUD mounts, in the same commit as the map; the map recentres
 * once on the first `hudinset` event, before the first paint.
 */
function publishInset(element: HTMLElement | null): (() => void) | undefined {
	if (element === null) return undefined;

	const root = document.documentElement;
	const publish = () => {
		const box = element.getBoundingClientRect();
		const isStrip = box.width > window.innerWidth * 0.6;
		root.style.setProperty("--hud-inset-top", `${String(isStrip ? Math.ceil(box.bottom) : 0)}px`);
		root.style.setProperty("--hud-inset-left", `${String(isStrip ? 0 : Math.ceil(box.right))}px`);
		window.dispatchEvent(new Event("hudinset"));
	};
	publish();
	const observer = typeof ResizeObserver === "function" ? new ResizeObserver(publish) : null;
	observer?.observe(element);
	window.addEventListener("resize", publish);
	return () => {
		observer?.disconnect();
		window.removeEventListener("resize", publish);
		root.style.removeProperty("--hud-inset-top");
		root.style.removeProperty("--hud-inset-left");
	};
}
