"use client";

import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";

import type { Action } from "@sunny-pastures/sim";

import { createApi } from "@/client/api";
import { getBrowserSession } from "@/client/session";
import { createFarmStore, selectLevel, type FarmStore } from "@/client/store";
import { Button, Panel, ToastRegion } from "@/components/ui";

import { FacilityPopover } from "../facilities";
import { Hud } from "../hud";
import { LevelUp } from "../levelUp";
import { FarmMap } from "../map";
import { OrderBoard } from "../orderBoard";
import { PenPopover } from "../pens";
import { PlotPopover } from "../plots";

/**
 * The game's client root (ADR-0010): it owns loading the farm through `src/client/` and shows the
 * loading and error states; once the farm is ready, the map fills the screen with the HUD over it
 * (#600), the order board's button in the HUD (#606, #612) and the toast region the HUD's refusals
 * show in. A test passes its own `store`; the app builds the real one.
 */
export interface GameProps {
	readonly store?: StoreApi<FarmStore>;
}

/** The loading and error states sit in the middle of the tablecloth, before the board is laid. */
const waitingClass = "grid min-h-dvh place-items-center bg-tablecloth p-6";

export default function Game({ store }: GameProps) {
	const [farmStore] = useState(() => store ?? createBrowserStore());
	const status = useStore(farmStore, (s) => s.status);
	const error = useStore(farmStore, (s) => s.error);
	const predicted = useStore(farmStore, (s) => s.predicted);
	const level = useStore(farmStore, selectLevel);

	useEffect(() => {
		void farmStore.getState().load();
		return () => {
			farmStore.getState().stop();
		};
	}, [farmStore]);

	const handleBuy = (action: Action) => {
		farmStore.getState().act(action);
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
				level={level}
				onBuy={handleBuy}
				renderLot={(lot, button) => {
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
			<Hud store={farmStore} actions={<OrderBoard store={farmStore} />} />
			<ToastRegion />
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
