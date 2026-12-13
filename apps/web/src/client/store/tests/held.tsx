import { act, render, type RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";
import type { StoreApi } from "zustand/vanilla";

import { FarmProvider } from "../context";
import type { FarmStore } from "../index";

// The store's seams for component tests: they render through the context `Game` provides, and set
// the store's state only through these helpers, so no component or test outside `client/store`
// calls `setState` (#1014).

/** Renders `ui` below a `FarmProvider` holding `store`, as `Game` provides it. */
export function renderWithStore(ui: ReactElement, store: StoreApi<FarmStore>): RenderResult {
	return render(<FarmProvider value={store}>{ui}</FarmProvider>);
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
