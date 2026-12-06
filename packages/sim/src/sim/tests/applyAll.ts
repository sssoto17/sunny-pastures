import { createSim, sliceContent } from "../../index.js";
import type { Action, FarmState, Sim } from "../../index.js";
import { expectAccepted } from "./expectAccepted.js";

const sliceSim = createSim(sliceContent);

/**
 * Applies `actions` to a farm in turn, each at its time, under `sim` (the slice's by default); fails
 * the test on a refusal.
 */
export function applyAll(
	farm: FarmState,
	actions: readonly [Action, number][],
	sim: Sim = sliceSim,
): FarmState {
	return actions.reduce(
		(current, [action, at]) => expectAccepted(sim.apply(current, action, at)),
		farm,
	);
}
