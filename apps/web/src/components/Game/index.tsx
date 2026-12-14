"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { StoreApi } from "zustand/vanilla";

import { createBrowserApi } from "@/client/api";
import { createFarmStore, selectIsReconnecting, selectLevel, type FarmStore } from "@/client/store";
import { FarmProvider, useFarm, useProvidedFarm } from "@/client/store/context";
import { Button, Flight, GoodPicture, Panel, ToastRegion } from "@/components/ui";

import { AwaySummaryBanner } from "../awaySummary";
import { FacilityPopover } from "../facilities";
import { Hud, type Landed } from "../hud";
import { LevelUp } from "../levelUp";
import { FarmMap, type GoodsFlight, type Lot } from "../map";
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
	const isReconnecting = useFarm(selectIsReconnecting);
	const act = useFarm((s) => s.act);
	const retry = useFarm((s) => s.retry);
	// Lifted, so the map's barn and order stall open the HUD's own dialogs (#950, decision 9).
	const [isStorageOpen, setIsStorageOpen] = useState(false);
	const [isOrdersOpen, setIsOrdersOpen] = useState(false);
	const { storageRef, flights, landed, handleCollect, handleLand } = useGoodsFlights();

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

	return (
		<>
			<FarmMap
				level={level}
				canAct={!isReconnecting}
				onBuy={act}
				onOpen={handleOpenLot}
				onCollect={handleCollect}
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
				storageRef={storageRef}
				landed={landed}
			/>
			{flights.map(({ id, flight, to }) => (
				<Flight
					key={id}
					from={flight.from}
					to={to}
					pieces={flight.goods.map((good, index) => (
						// A flight's pieces never reorder, so a piece's place is its key.
						<GoodPicture key={`${good}-${String(index)}`} id={good} size="xs" />
					))}
					onLand={() => {
						handleLand(id, flight.words);
					}}
				/>
			))}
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

interface FlightOnScreen {
	readonly id: number;
	readonly flight: GoodsFlight;
	/** The middle of the Storage tile as the goods took off. */
	readonly to: { readonly x: number; readonly y: number };
}

/**
 * The goods flying from the map to the HUD's Storage tile (#1054): `Game` composes the two, since
 * no feature imports another. A collect on the map adds a flight to the tile's middle; its landing
 * bumps the tile and shows what landed. Pattern: lifted state in the composer; rejected: a window
 * event between the map and the HUD.
 */
function useGoodsFlights() {
	const storageRef = useRef<HTMLButtonElement>(null);
	const [flights, setFlights] = useState<readonly FlightOnScreen[]>([]);
	const [landed, setLanded] = useState<Landed>({ count: 0, words: "" });
	const nextId = useRef(0);

	const handleCollect = useCallback((flight: GoodsFlight) => {
		const tile = storageRef.current?.getBoundingClientRect();
		const to =
			tile === undefined
				? flight.from
				: { x: tile.left + tile.width / 2, y: tile.top + tile.height / 2 };
		nextId.current += 1;
		const id = nextId.current;
		setFlights((current) => [...current, { id, flight, to }]);
	}, []);
	const handleLand = useCallback((id: number, words: string) => {
		setFlights((current) => current.filter((flight) => flight.id !== id));
		setLanded((last) => ({ count: last.count + 1, words }));
	}, []);
	return { storageRef, flights, landed, handleCollect, handleLand };
}

/** The real store, over the game API and the browser's session; both are read only once it loads. */
function createBrowserStore(): StoreApi<FarmStore> {
	return createFarmStore({ api: createBrowserApi() });
}
