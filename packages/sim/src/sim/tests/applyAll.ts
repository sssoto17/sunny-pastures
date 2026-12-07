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

/** Applies each of `actions` at the one time `at` under `sim`; fails the test on a refusal. */
export function applyAllAt(
	farm: FarmState,
	actions: readonly Action[],
	at: number,
	sim: Sim,
): FarmState {
	return applyAll(
		farm,
		actions.map((action) => [action, at]),
		sim,
	);
}
