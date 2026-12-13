import { act, render, type RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";
import type { StoreApi } from "zustand/vanilla";

import { currentRulesVersion, type FarmState } from "@sunny-pastures/sim";

import { FarmProvider } from "../context";
import { createFarmStore, type FarmStore } from "../index";
import { deriveView } from "../view";
import { createFakeApi } from "./fakeApi";

// The store's seams for component tests: they render through the context `Game` provides, and set
// the store's state only through these helpers, so no component or test outside `client/store`
// calls `setState` (#1014).

/** Renders `ui` below a `FarmProvider` holding `store`, as `Game` provides it. */
export function renderWithStore(ui: ReactElement, store: StoreApi<FarmStore>): RenderResult {
	return render(<FarmProvider value={store}>{ui}</FarmProvider>);
}

/** A ready store holding `farm`, confirmed and predicted at its own time, with no clock tick. */
export function createHeldStore(farm: FarmState): StoreApi<FarmStore> {
	const store = createFarmStore({ api: createFakeApi().api });
	holdFarm(store, farm);
	return store;
}

/** Makes `farm` the store's confirmed and predicted farm, as a confirmed answer would. */
export function holdFarm(store: StoreApi<FarmStore>, farm: FarmState): void {
	const confirmed = { seq: 0, at: farm.time, state: farm, rulesVersion: currentRulesVersion };
	act(() => {
		store.setState({
			status: "ready",
			confirmed,
			pending: [],
			now: farm.time,
			...deriveView(store.getState(), farm),
		});
	});
}

/** Sets the fields a test drives directly: a refusal, the away summary or the clock. */
export function setFarmFields(
	store: StoreApi<FarmStore>,
	fields: Partial<Pick<FarmStore, "lastRefusal" | "awaySummary" | "now">>,
): void {
	act(() => {
		store.setState(fields);
	});
}
