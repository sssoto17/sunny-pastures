"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { StoreApi } from "zustand/vanilla";

import { createBrowserApi } from "@/client/api";
import { isArtSet } from "@/client/art";
import { getBrowserSession } from "@/client/session";
import { preloadAllSprites, waitForFirstView } from "@/client/sprites";
import {
	createFarmStore,
	selectIsReconnecting,
	selectLevel,
	selectReachedLevel,
	type FarmStore,
} from "@/client/store";
import { FarmProvider, useFarm, useProvidedFarm } from "@/client/store/context";
import { LayoutProvider } from "@/components/layout";
import { Button, Flight, GoodPicture, Panel, ToastRegion, type OpenState } from "@/components/ui";

import { Account, type AccountView } from "../account";
import { FacilityPopover } from "../facilities";
import { Hud, type Landed } from "../hud";
import { LevelUp } from "../levelUp";
import { FarmMap, HeldLevel, type GlideTo, type GoodsFlight, type Lot } from "../map";
import { NamePrompt } from "../namePrompt";
import { OrderBoard } from "../orderBoard";
import { PenPopover } from "../pens";
import { PlotField } from "../plots";
import { HintStatus } from "./hintStatus";
import { useIntroduction } from "./introduction";

/** The loading and error states sit in the middle of the tablecloth, before the field is laid. */
const waitingClass = "grid min-h-dvh place-items-center bg-tablecloth p-6";
/**
 * The reconnecting notice: a card under the player panel, where the HUD's notices stand (#1177,
 * admin 16 Dec 2026), 8 px under its 60 px row, so it covers neither the coins nor the map buttons.
 */
const reconnectingClass =
	"fixed top-[calc(max(1rem,env(safe-area-inset-top))+4.25rem)] left-[max(1rem,env(safe-area-inset-left))] z-60 rounded-full border border-transparent bg-card px-4 py-2 font-bold text-ink shadow-raised forced-colors:border-[CanvasText] phone:top-[calc(max(0.75rem,env(safe-area-inset-top))+4.25rem)] phone:left-[max(0.75rem,env(safe-area-inset-left))]";

/**
 * The game's client root (ADR-0010): it owns loading the farm through `src/client/` and shows the
 * loading and error states; once the farm is ready, the map fills the screen with the HUD over it
 * (#600), the order board's button in the HUD (#606, #612) and the toast region the HUD's
 * refusals show in. It provides the farm store to every component below it (#1002, decision 2):
 * the app builds the real one; a test provides its own through a `FarmProvider` above it, so no
 * component takes the store as a prop. It provides the layout context too, through which the HUD
 * tells the map the box it covers (#1017).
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
			<LayoutProvider>
				{/* The account talks to Auth, so only the real store's game has one (MUST-20). */}
				<Account getSession={provided === null ? getBrowserSession : null}>
					{(account) => <GameScreen account={account} />}
				</Account>
			</LayoutProvider>
		</FarmProvider>
	);
}

/**
 * The screen for the farm's status. It reads neither the predicted farm nor the clock, so the tick
 * redraws only what shows a slice that changed (#1002, decision 3).
 */
function GameScreen({ account }: { readonly account: AccountView }) {
	const status = useFarm((s) => s.status);
	const error = useFarm((s) => s.error);
	const level = useFarm(selectLevel);
	const hasName = useFarm((s) => s.name !== null);
	const retry = useFarm((s) => s.retry);

	const handleRetry = () => {
		void retry();
	};
	// The new rules are in the new page's code, so loading the farm again can't help (ADR-0006).
	const handleReload = () => {
		globalThis.location.reload();
	};

	// Before the error a load without a session ends in, so the card stands on the plain tablecloth
	// (#1537). The toasts are here for a Google sign-in that can't start.
	if (account.isSignedOut) {
		return (
			<div className={waitingClass}>
				<ToastRegion />
			</div>
		);
	}

	if (status === "error" || status === "outdated") {
		return (
			<div className={waitingClass}>
				<div className="w-full max-w-sm">
					<Panel label="Your farm">
						<p role="alert">{error}</p>
						{status === "outdated" ? (
							<Button variant="primary" onPress={handleReload}>
								Reload
							</Button>
						) : (
							<Button variant="primary" onPress={handleRetry}>
								Try again
							</Button>
						)}
					</Panel>
				</div>
			</div>
		);
	}

	// The Level is null exactly while the farm has no prediction yet.
	if (status === "loading" || level === null) return <Loading />;

	// A first visit picks a display name before the farm opens; a return visit has one (MUST-09.1,
	// MUST-09.2; #872). On the tablecloth, as loading is, so the map isn't laid behind the question.
	if (!hasName) {
		return (
			<div className={waitingClass}>
				<NamePrompt signIn={account.signIn} />
			</div>
		);
	}

	return (
		<PictureWait>
			{(isWaiting) => <FarmScreen account={account} isCovered={isWaiting} />}
		</PictureWait>
	);
}

/** "Loading your farm…" on the tablecloth; over the farm, as `PictureWait` lays it, with `isOver`. */
function Loading({ isOver = false }: { readonly isOver?: boolean }) {
	return (
		<div
			className={`${waitingClass} font-display text-xl text-muted ${isOver ? "fixed inset-0 z-70" : ""}`}
		>
			<p role="status">Loading your farm…</p>
		</div>
	);
}

/**
 * The farm under the loading screen until every picture its first view draws has loaded and
 * decoded, so the map appears whole; at most `pictureWaitCap`, then it shows anyway. Then the rest
 * of the sprites preload in idle time (#1295). With the art unset there is nothing to wait for.
 * The farm is laid out underneath, inert, since only its own `<img>`s know what is in view.
 * Pattern: the real map as its own preload list. Rejected: a list of the first view's pictures
 * worked out from the farm and the camera, which would copy the map's layout.
 */
function PictureWait({ children }: { readonly children: (isWaiting: boolean) => ReactNode }) {
	const [isWaiting, setIsWaiting] = useState(isArtSet);
	useEffect(() => {
		if (!isArtSet()) return;

		const live: { isLive: boolean; cancel: (() => void) | null } = { isLive: true, cancel: null };
		void (async () => {
			await waitForFirstView();
			if (!live.isLive) return;

			setIsWaiting(false);
			live.cancel = preloadAllSprites();
		})();
		return () => {
			live.isLive = false;
			live.cancel?.();
		};
	}, []);
	return (
		<>
			<div className="contents" inert={isWaiting}>
				{children(isWaiting)}
			</div>
			{isWaiting && <Loading isOver />}
		</>
	);
}

/** The Level a new farm reaches first: farms start at Level 1. */
const firstLevelUp = 2;

interface FarmScreenProps {
	readonly account: AccountView;
	/**
	 * Whether "Loading your farm…" still covers the farm (#1295). The level-up dialog waits for it:
	 * it opens in a portal, outside the farm's `inert`, and would take focus behind the cover.
	 */
	readonly isCovered: boolean;
}

/**
 * The farm itself, once it has loaded and has a name: the map, the HUD and what flies between them.
 * Its own component, so the goods' flights (#1054) and the lifted dialogs live only while it shows.
 */
function FarmScreen({ account, isCovered }: FarmScreenProps) {
	const isReconnecting = useFarm(selectIsReconnecting);
	const act = useFarm((s) => s.act);
	// Lifted, so the map's barn and order stall open the HUD's own dialogs (#950, decision 9).
	const [isStorageOpen, setIsStorageOpen] = useState(false);
	const [isOrdersOpen, setIsOrdersOpen] = useState(false);
	// Lifted, so a pen's "go to the mill" opens the feed mill's panel and the map glides to it,
	// and glides back as that panel closes; on a phone a pen's panel glides its pen into view (#1263).
	const [openLot, setOpenLot] = useState<Pick<Lot, "kind" | "index"> | null>(null);
	const [glideTo, setGlideTo] = useState<GlideTo | null>(null);
	const handleGoTo = (facility: number) => {
		const mill = { kind: "facility", index: facility } as const;
		setOpenLot(mill);
		setGlideTo(mill);
	};
	const shareOpen = (kind: "facility" | "pen", index: number) => ({
		isOpen: openLot?.kind === kind && openLot.index === index,
		onOpenChange: (isOpen: boolean) => {
			const lot = { kind, index, isPhoneOnly: kind === "pen" };
			setOpenLot(isOpen ? lot : null);
			setGlideTo(isOpen && kind === "pen" ? lot : null);
		},
	});
	// On a desktop the map stays in use beside an open panel, so whatever opens next closes it: one
	// panel at a time, as when it was modal.
	const closePanel = () => {
		setOpenLot(null);
		setGlideTo(null);
	};
	const openAlone = (isOpen: boolean, setIsOpen: (isOpen: boolean) => void): OpenState => ({
		isOpen,
		onOpenChange: (isNowOpen) => {
			if (isNowOpen) closePanel();
			setIsOpen(isNowOpen);
		},
	});
	const storage = openAlone(isStorageOpen, setIsStorageOpen);
	const orders = openAlone(isOrdersOpen, setIsOrdersOpen);
	const { storageRef, flights, landed, handleCollect, handleLand } = useGoodsFlights();

	// The onboarding tag shows one thing at a time, so it waits while anything else is open (#1439).
	const selfOpening = useSelfOpening(account.hud.kind !== "linked");
	const { setLevelUp } = selfOpening;
	// The first level-up takes the order board's place, so a new player closes one dialog, not two
	// (admin, 22 Dec 2026, #1439). Later ones leave the board to a player with more to deliver.
	const handleLevelUpChange = useCallback(
		(shown: number | null, last: number) => {
			setLevelUp({ shown, last });
			if (shown === firstLevelUp) setIsOrdersOpen(false);
		},
		[setLevelUp],
	);
	const isOpen = !selfOpening.isAway || isStorageOpen || isOrdersOpen || openLot !== null;
	const isIntroduced = useIntroduction();
	const isHintShown = !isCovered && !isOpen && !isIntroduced;

	const handleOpenLot = (lot: Lot) => {
		if (lot.kind === "barn") storage.onOpenChange(true);
		if (lot.kind === "orderStall") orders.onOpenChange(true);
	};

	return (
		<>
			<PlotField onHarvest={handleCollect} onOpen={closePanel}>
				{(renderPlot, { plantingPlot, isBusy }) => (
					<>
						<HintStatus isShown={isHintShown && !isBusy} isPlanting={plantingPlot !== null} />
						<HeldLevel level={selfOpening.heldLevel}>
							<FarmMap
								hint={isHintShown && !isBusy ? { openPlot: plantingPlot } : null}
								canAct={!isReconnecting}
								onBuy={act}
								onOpen={handleOpenLot}
								onCollect={handleCollect}
								glideTo={glideTo}
								onTurnTo={closePanel}
								renderLot={(lot, button, stage) => {
									// The barn and the stall open a dialog through onOpen, not a popover.
									if (lot.kind === "barn" || lot.kind === "orderStall") return button;

									if (lot.kind === "plot") return renderPlot(lot.index, lot.label, button);

									if (lot.kind === "pen") {
										return (
											<PenPopover
												index={lot.index}
												label={lot.label}
												trigger={button}
												stage={stage}
												onGoTo={handleGoTo}
												open={shareOpen("pen", lot.index)}
											/>
										);
									}

									return (
										<FacilityPopover
											index={lot.index}
											label={lot.label}
											trigger={button}
											open={shareOpen("facility", lot.index)}
										/>
									);
								}}
							/>
						</HeldLevel>
						<Hud
							storageOpen={storage}
							noteOpen={selfOpening.note}
							isCountHeld={selfOpening.heldLevel !== null}
							actions={
								<OrderBoard
									open={orders}
									isHinted={isHintShown && !isBusy && plantingPlot === null}
								/>
							}
							storageRef={storageRef}
							landed={landed}
							account={account.hud}
						/>
					</>
				)}
			</PlotField>
			<GoodsFlights flights={flights} onLand={handleLand} />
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
			{!isCovered && (
				<LevelUp onClose={account.onLevelUpClose} onLevelChange={handleLevelUpChange} />
			)}
		</>
	);
}

interface FlightOnScreen {
	readonly id: number;
	readonly flight: GoodsFlight;
	/** The middle of the Storage tile as the goods took off. */
	readonly to: { readonly x: number; readonly y: number };
}

interface GoodsFlightsProps {
	readonly flights: readonly FlightOnScreen[];
	readonly onLand: (id: number, goods: readonly string[]) => void;
}

/** Each flight on its way to Storage, its pieces drawn as the goods' pictures (#1054). */
function GoodsFlights({ flights, onLand }: GoodsFlightsProps) {
	return flights.map(({ id, flight, to }) => (
		<Flight
			key={id}
			from={flight.from}
			to={to}
			pieces={flight.goods.map((good, index) => (
				// A flight's pieces never reorder, so a piece's place is its key.
				<GoodPicture key={`${good}-${String(index)}`} id={good} size="xs" />
			))}
			onLand={() => {
				onLand(id, flight.goods);
			}}
		/>
	));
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
	const [landed, setLanded] = useState<Landed>({ count: 0, goods: [] });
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
	const handleLand = useCallback((id: number, goods: readonly string[]) => {
		setFlights((current) => current.filter((flight) => flight.id !== id));
		setLanded((last) => ({ count: last.count + 1, goods }));
	}, []);
	return { storageRef, flights, landed, handleCollect, handleLand };
}

/** The real store, over the game API and the browser's session; both are read only once it loads. */
function createBrowserStore(): StoreApi<FarmStore> {
	return createFarmStore({ api: createBrowserApi() });
}

/** What `useSelfOpening` returns. */
interface SelfOpening {
	/** True once the save note and the level-up dialog are closed, with neither about to open. */
	readonly isAway: boolean;
	/** The save note's open state, for the HUD. */
	readonly note: OpenState;
	/**
	 * The Level the player was last shown, from a new Level's action until its dialog is closed; else
	 * null. The map's lots and the coin meter wait on it, so they change as the player looks (#1486).
	 */
	readonly heldLevel: number | null;
	/** Takes what the level-up dialog shows. */
	readonly setLevelUp: (levelUp: LevelUpShown) => void;
}

interface LevelUpShown {
	/** The Level on the dialog, or null once it is closed. */
	readonly shown: number | null;
	readonly last: number;
}

/**
 * The two dialogs that open by themselves, which the onboarding tag waits for (#1439): the save note
 * on a first visit, unless the farm is linked and has none (`hasNote`), and the level-up dialog.
 * Each is unknown until it has had its chance to open, so the tag never shows for a moment before.
 */
function useSelfOpening(hasNote: boolean): SelfOpening {
	const [isNoteOpen, setIsNoteOpen] = useState<boolean | null>(null);
	const [levelUp, setLevelUp] = useState<LevelUpShown | null>(null);
	// A Level predicted by anything but a delivery waits for the server, so its dialog is to come.
	const isReached = useFarm((store) => selectLevel(store) === selectReachedLevel(store));
	const isLevelShown = levelUp !== null && levelUp.shown === null && isReached;
	return {
		isAway: (!hasNote || isNoteOpen === false) && isLevelShown,
		heldLevel: isLevelShown ? null : (levelUp?.last ?? null),
		note: { isOpen: isNoteOpen === true, onOpenChange: setIsNoteOpen },
		setLevelUp,
	};
}
