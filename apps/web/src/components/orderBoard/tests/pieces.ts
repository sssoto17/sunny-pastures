import { act } from "@testing-library/react";

import { currentRulesVersion, type FarmState, type OrderSlot } from "@sunny-pastures/sim";

import type { Api } from "@/client/api";
import { clientSim as sim } from "@/client/sim";
import { createFarmStore } from "@/client/store";
import { setFarmFields } from "@/client/store/tests/held";

// The board's pieces on a loaded farm (#914), for the tile's and the panel's tests.

const start = 1_000_000;

// The seed "farm-test" draws three wheat orders: 3, 4 and 6 wheat. With 4 wheat in the silo, the
// first can be delivered and the third is short by 2.
const seeded: FarmState = sim.advance({ ...sim.newFarm("farm-test"), silo: { wheat: 4 } }, start);

/** An empty slot that refills 2 min after the store's clock. */
export const emptySlot: OrderSlot = { status: "empty", refillAt: start + 120_000 };

/** A store that has loaded the seeded farm, with its clock stopped. */
export async function loadStore() {
	const api: Api = {
		loadFarm: () =>
			Promise.resolve({
				ok: true,
				farm: { seq: 0, at: start, state: seeded, rulesVersion: currentRulesVersion },
				name: "Clover",
			}),
		sendAction: () => Promise.reject(new Error("The pieces send nothing.")),
		setName: () => Promise.reject(new Error("The pieces name no one.")),
	};
	const store = createFarmStore({ api });
	await act(() => store.getState().load());
	store.getState().stop();
	setFarmFields(store, { now: start });
	return store;
}

/** The seeded board's slot at `index`. */
export function getSlot(index: number): OrderSlot {
	const slot = seeded.board[index];
	if (slot === undefined) throw new Error("The seeded board has no such slot.");
	return slot;
}
