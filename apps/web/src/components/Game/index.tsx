"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import type { Action } from "@sunny-pastures/sim";

import { createApi } from "@/client/api";
import { getBrowserSession } from "@/client/session";
import { createFarmStore, selectIsReconnecting, selectLevel, type FarmStore } from "@/client/store";
import { Button, Panel, ToastRegion } from "@/components/ui";

import { AwaySummaryBanner } from "../awaySummary";
import { FacilityPopover } from "../facilities";
import { Hud } from "../hud";
import { LevelUp } from "../levelUp";
import { FarmMap, type Lot } from "../map";
import { OrderBoard } from "../orderBoard";
import { PenPopover } from "../pens";
import { PlotPopover } from "../plots";

/**
 * The game's client root (ADR-0010): it owns loading the farm through `src/client/` and shows the
 * loading and error states; once the farm is ready, the map fills the screen with the HUD over it
 * (#600), the order board's button and the away summary's banner in the HUD (#606, #612, #867) and
 * the toast region the HUD's refusals show in. A test passes its own `store`; the app builds the real one.
 */
export interface GameProps {
	readonly store?: StoreApi<FarmStore>;
}

/** The loading and error states sit in the middle of the tablecloth, before the field is laid. */
const waitingClass = "grid min-h-dvh place-items-center bg-tablecloth p-6";
/**
 * The reconnecting notice: a card in the bottom-left corner, level with the map controls' tray in
 * the other (map/index.tsx), so it covers neither the HUD's coins at 360 px nor the toasts.
 */
const reconnectingClass =
	"fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-60 rounded-full border border-transparent bg-card px-4 py-2 font-bold text-ink shadow-raised forced-colors:border-[CanvasText]";

export default function Game({ store }: GameProps) {
	const [farmStore] = useState(() => store ?? createBrowserStore());
	const status = useStore(farmStore, (s) => s.status);
	const error = useStore(farmStore, (s) => s.error);
	const predicted = useStore(farmStore, (s) => s.predicted);
	const now = useStore(farmStore, (s) => s.now);
	const level = useStore(farmStore, selectLevel);
	const isReconnecting = useStore(farmStore, selectIsReconnecting);
	// Lifted, so the map's barn and order stall open the HUD's own dialogs (#950, decision 9).
	const [isStorageOpen, setIsStorageOpen] = useState(false);
	const [isOrdersOpen, setIsOrdersOpen] = useState(false);

	useEffect(() => {
		void farmStore.getState().load();
		return () => {
			farmStore.getState().stop();
		};
	}, [farmStore]);

	const handleBuy = (action: Action) => {
		farmStore.getState().act(action);
	};

	const handleOpenLot = (lot: Lot) => {
		if (lot.kind === "barn") setIsStorageOpen(true);
		if (lot.kind === "orderStall") setIsOrdersOpen(true);
	};

	const handleRetry = () => {
		farmStore.setState({ status: "loading", error: null });
		void farmStore.getState().load();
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

	if (status === "loading" || predicted === null || level === null) {
		return (
			<div className={`${waitingClass} font-display text-xl text-muted`}>
				<p role="status">Loading your farm…</p>
			</div>
		);
	}

	return (
		<>
			<FarmMap
				farm={predicted}
				now={now}
				level={level}
				canAct={!isReconnecting}
				onBuy={handleBuy}
				onOpen={handleOpenLot}
				renderLot={(lot, button) => {
					// The barn and the stall open a dialog through onOpen, not a popover.
					if (lot.kind === "barn" || lot.kind === "orderStall") return button;

					if (lot.kind === "plot") {
						return (
							<PlotPopover store={farmStore} index={lot.index} label={lot.label} trigger={button} />
						);
					}

					if (lot.kind === "pen") {
						return (
							<PenPopover store={farmStore} index={lot.index} label={lot.label} trigger={button} />
						);
					}

					return (
						<FacilityPopover
							store={farmStore}
							index={lot.index}
							label={lot.label}
							trigger={button}
						/>
					);
				}}
			/>
			<Hud
				store={farmStore}
				storageOpen={{ isOpen: isStorageOpen, onOpenChange: setIsStorageOpen }}
				actions={
					<OrderBoard
						store={farmStore}
						open={{ isOpen: isOrdersOpen, onOpenChange: setIsOrdersOpen }}
					/>
				}
				notice={<AwaySummaryBanner store={farmStore} />}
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
			<LevelUp store={farmStore} />
		</>
	);
}

/** The real store, over the game API and the browser's session; both are read only once it loads. */
function createBrowserStore(): StoreApi<FarmStore> {
	return createFarmStore({
		api: createApi({
			fetch: (path, init) => fetch(path, init),
			session: {
				getAccessToken: () => getBrowserSession().getAccessToken(),
				refreshAccessToken: () => getBrowserSession().refreshAccessToken(),
			},
		}),
	});
}
