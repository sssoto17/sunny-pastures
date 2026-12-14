"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { StoreApi } from "zustand/vanilla";

import { createBrowserApi } from "@/client/api";
import { createFarmStore, selectIsReconnecting, selectLevel, type FarmStore } from "@/client/store";
import { FarmProvider, useFarm, useProvidedFarm } from "@/client/store/context";
import { Button, Panel, ToastRegion } from "@/components/ui";

import { AwaySummaryBanner } from "../awaySummary";
import { FacilityPopover } from "../facilities";
import { Hud } from "../hud";
import { LevelUp } from "../levelUp";
import { FarmMap, type Lot } from "../map";
import { NamePrompt } from "../namePrompt";
import { OrderBoard } from "../orderBoard";
import { PenPopover } from "../pens";
import { PlotPopover } from "../plots";

/** The loading and error states sit in the middle of the tablecloth, before the field is laid. */
const waitingClass = "grid min-h-dvh place-items-center bg-tablecloth p-6";
/**
 * The reconnecting notice: a card in the bottom-left corner, level with the map controls' tray in
 * the other (map/index.tsx), so it covers neither the HUD's coins at 360 px nor the toasts.
 */
const reconnectingClass =
	"fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-60 rounded-full border border-transparent bg-card px-4 py-2 font-bold text-ink shadow-raised forced-colors:border-[CanvasText]";

/**
 * The game's client root (ADR-0010): it owns loading the farm through `src/client/` and shows the
 * loading and error states; once the farm is ready, the map fills the screen with the HUD over it
 * (#600), the order board's button and the away summary's banner in the HUD (#606, #612, #867) and
 * the toast region the HUD's refusals show in. It provides the farm store to every component below
 * it (#1002, decision 2): the app builds the real one; a test provides its own through a
 * `FarmProvider` above it, so no component takes the store as a prop.
 */
export default function Game() {
	const provided = useProvidedFarm();
	const [farmStore] = useState(() => provided ?? createBrowserStore());

	useEffect(() => {
		void farmStore.getState().load();
		return () => {
			farmStore.getState().stop();
		};
	}, [farmStore]);

	return (
		<FarmProvider value={farmStore}>
			<GameScreen />
		</FarmProvider>
	);
}

/**
 * The screen for the farm's status. It reads neither the predicted farm nor the clock, so the tick
 * redraws only what shows a slice that changed (#1002, decision 3).
 */
function GameScreen() {
	const status = useFarm((s) => s.status);
	const error = useFarm((s) => s.error);
	const level = useFarm(selectLevel);
	const hasName = useFarm((s) => s.name !== null);
	const isReconnecting = useFarm(selectIsReconnecting);
	const act = useFarm((s) => s.act);
	const retry = useFarm((s) => s.retry);
	// Lifted, so the map's barn and order stall open the HUD's own dialogs (#950, decision 9).
	const [isStorageOpen, setIsStorageOpen] = useState(false);
	const [isOrdersOpen, setIsOrdersOpen] = useState(false);

	const handleOpenLot = (lot: Lot) => {
		if (lot.kind === "barn") setIsStorageOpen(true);
		if (lot.kind === "orderStall") setIsOrdersOpen(true);
	};

	const handleRetry = () => {
		void retry();
	};

	if (status === "error") {
		return (
			<div className={waitingClass}>
				<div className="w-full max-w-sm">
					<Panel label="Your farm">
						<p role="alert">{error}</p>
						<Button variant="primary" onPress={handleRetry}>
							Try again
						</Button>
					</Panel>
				</div>
			</div>
		);
	}

	// The Level is null exactly while the farm has no prediction yet.
	if (status === "loading" || level === null) {
		return (
			<div className={`${waitingClass} font-display text-xl text-muted`}>
				<p role="status">Loading your farm…</p>
			</div>
		);
	}

	// A first visit picks a display name before the farm opens; a return visit has one (MUST-09.1,
	// MUST-09.2; #872). On the tablecloth, as loading is, so the map isn't laid behind the question.
	if (!hasName) {
		return (
			<div className={waitingClass}>
				<NamePrompt />
			</div>
		);
	}

	return (
		<>
			<FarmMap
				level={level}
				canAct={!isReconnecting}
				onBuy={act}
				onOpen={handleOpenLot}
				renderLot={(lot, button) => {
					// The barn and the stall open a dialog through onOpen, not a popover.
					if (lot.kind === "barn" || lot.kind === "orderStall") return button;

					if (lot.kind === "plot") {
						return <PlotPopover index={lot.index} label={lot.label} trigger={button} />;
					}

					if (lot.kind === "pen") {
						return <PenPopover index={lot.index} label={lot.label} trigger={button} />;
					}

					return <FacilityPopover index={lot.index} label={lot.label} trigger={button} />;
				}}
			/>
			<Hud
				storageOpen={{ isOpen: isStorageOpen, onOpenChange: setIsStorageOpen }}
				actions={<OrderBoard open={{ isOpen: isOrdersOpen, onOpenChange: setIsOrdersOpen }} />}
				notice={<AwaySummaryBanner />}
			/>
			<ToastRegion />
			{/* Always in the page, so a screen reader hears the text arrive (MUST-12.5, BASE-03). React
			    Aria hides what is outside an open popover from assistive tech; its top-layer mark,
			    which its toast region carries too, keeps this live region heard. On the body, beside
			    the toasts, so the rest of the game is hidden as one. */}
			{createPortal(
				<p
					role="status"
					data-react-aria-top-layer="true"
					className={isReconnecting ? reconnectingClass : undefined}
				>
					{isReconnecting ? "Reconnecting…" : ""}
				</p>,
				document.body,
			)}
			<LevelUp />
		</>
	);
}

/** The real store, over the game API and the browser's session; both are read only once it loads. */
function createBrowserStore(): StoreApi<FarmStore> {
	return createFarmStore({ api: createBrowserApi() });
}
