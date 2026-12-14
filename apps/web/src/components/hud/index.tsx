"use client";

import { useCallback, type ReactNode, type Ref } from "react";

import { selectCoins, selectLevelProgress, selectStorage } from "@/client/store";
import { useFarm } from "@/client/store/context";
import { usePublishHudInset, type HudInset } from "@/components/layout";
import type { OpenState } from "@/components/ui";

import { CoinMeter, LevelMeter } from "./meters";
import { useRefusalToasts } from "./refusals";
import { StorageButton, type Landed } from "./storage";

export type { Landed } from "./storage";

/**
 * The HUD (ADR-0010; #600): the farm's coins, its Level with the XP toward the next one, and its
 * storage, each read from the store through its selector so the clock tick redraws only what
 * changed. It also shows each refusal as a toast. It is the player's own board over the map
 * (#612), pieces along the top edge rather than one card: the Level meter and the saved-here note
 * on the left (#907), and on the right the coin meter with the order board and Storage buttons
 * after it (#911), with the away summary under the note (#867). Its z-index is under the
 * dialogs' scrim (z-50), so a dialog covers it.
 */
export interface HudProps {
	/** More buttons left of "Storage": the game puts the order board's here (#606). */
	readonly actions?: ReactNode;
	/**
	 * A notice under the card, inside the box the HUD publishes, so the map keeps keyboard-focused
	 * lots clear of it too (WCAG 2.4.11): the game puts the away summary here (#867).
	 */
	readonly notice?: ReactNode;
	/** The storage dialog's open state, shared with the map's barn (#950). */
	readonly storageOpen?: OpenState;
	/** The Storage tile's element, where the map's collected goods fly to (#1054). */
	readonly storageRef?: Ref<HTMLButtonElement>;
	/** Goods landed on Storage: each landing bumps the tile and shows its words (#1054). */
	readonly landed?: Landed;
}

export function Hud({ actions, notice, storageOpen, storageRef, landed }: HudProps) {
	const coins = useFarm(selectCoins);
	const progress = useFarm(selectLevelProgress);
	const storage = useFarm(selectStorage);
	useRefusalToasts();
	const publish = usePublishHudInset();
	const publishInset = useCallback(
		(element: HTMLElement | null) => measureInset(element, publish),
		[publish],
	);

	if (coins === null || progress === null || storage === null) return null;

	return (
		<section
			aria-label="Farm status"
			className="pointer-events-none fixed inset-x-0 top-0 z-40 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4"
		>
			{/* The measured box (measureInset), a strip across the top at every width. Only its pieces
			    take the pointer, so the map between them stays playable. On a phone the two sides
			    dissolve (`contents`) into one grid: the Level and the coins on the first row, the note
			    and the buttons on the second. On a short screen (a phone on its side, 400% zoom) it
			    scrolls rather than hiding its buttons below the fold (WCAG 1.4.10). */}
			<div
				ref={publishInset}
				className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 sm:flex sm:justify-between [@media(max-height:32rem)]:max-h-[calc(100dvh-1.5rem)] [@media(max-height:32rem)]:overflow-y-auto [@media(max-height:32rem)]:overscroll-contain"
			>
				<div className="contents sm:grid sm:w-80 sm:gap-2">
					<div className="pointer-events-auto col-start-1 row-start-1 min-w-0 sm:grid sm:h-14 sm:items-center">
						<LevelMeter progress={progress} />
					</div>
					{/* MUST-09.3: the farm belongs to the browser's anonymous user until email linking
					    (SHOULD-04) exists, so this names only what is true now. */}
					<p className="pointer-events-auto col-start-1 row-start-2 self-start rounded-md border border-transparent bg-card/90 px-3 py-1.5 text-xs text-muted shadow-flat forced-colors:border-[CanvasText]">
						Your farm is saved in this browser only, so clearing its data or using another browser
						starts a new farm.
					</p>
					{/* The away summary (#867), under the note and inside the measured box, so the map keeps
					    focused lots clear of it too; empty:hidden drops its row while there is nothing. */}
					<div className="pointer-events-auto col-span-2 row-start-3 empty:hidden sm:col-span-1">
						{notice}
					</div>
				</div>
				<div className="contents sm:flex sm:items-center sm:gap-3">
					{/* The coins, then the order board and the barn at the edge (#911). From 640 px the meters
					    centre on the tiles' 56 px row, the Level through its own row of that height. */}
					<div className="pointer-events-auto col-start-2 row-start-1 justify-self-end">
						<CoinMeter coins={coins} />
					</div>
					<div className="pointer-events-auto col-start-2 row-start-2 flex gap-2 justify-self-end">
						{actions}
						<StorageButton
							storage={storage}
							{...(storageOpen ? { open: storageOpen } : {})}
							{...(storageRef === undefined ? {} : { tileRef: storageRef })}
							{...(landed === undefined ? {} : { landed })}
						/>
					</div>
				</div>
			</div>
		</section>
	);
}

/**
 * Measures the box the HUD covers and publishes it to `Game`'s layout context, in px, so the map
 * centres the farm and keyboard-focused lots in what is left (#612, #1017; WCAG 2.4.11). A strip
 * across the top insets the top; a corner card, beside the farm, insets the left. A ref callback,
 * so it measures as the HUD mounts, in the same commit as the map, which recentres on the first
 * inset before the first paint. With no layout above (the HUD tested alone), it measures nothing.
 */
function measureInset(
	element: HTMLElement | null,
	publish: ((inset: HudInset) => void) | null,
): (() => void) | undefined {
	if (element === null || publish === null) return undefined;

	const measure = () => {
		const box = element.getBoundingClientRect();
		const isStrip = box.width > window.innerWidth * 0.6;
		publish({ top: isStrip ? Math.ceil(box.bottom) : 0, left: isStrip ? 0 : Math.ceil(box.right) });
	};
	measure();
	const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
	observer?.observe(element);
	window.addEventListener("resize", measure);
	return () => {
		observer?.disconnect();
		window.removeEventListener("resize", measure);
		// The HUD's box is gone, so it covers nothing (the map's camera clamps to the whole screen).
		publish({ top: 0, left: 0 });
	};
}
