import { describe, expect, it } from "vitest";

import { createSim, sliceContent } from "../../index.js";
import type { Action, FarmState } from "../../index.js";
import { ownedFacility } from "./ownedFacility.js";

const sim = createSim(sliceContent);
const newFarm = sim.newFarm("farm-1");
const withMill: FarmState = { ...newFarm, facilities: [ownedFacility(), null, null] };
const startFeed: Action = { type: "startJob", facility: 0, recipe: "chickenFeed" };

describe("attempt", () => {
	it("gives the farm apply gives when the rules accept the action", () => {
		const action: Action = { type: "plant", plot: 3, crop: "wheat" };

		expect(sim.attempt(newFarm, action, 1_000)).toEqual(sim.apply(newFarm, action, 1_000));
	});

	it.each([
		["a short good, by how many", withMill, startFeed, { kind: "goods", good: "wheat", short: 2 }],
		[
			"short coins, by how many",
			{ ...newFarm, coins: 1 },
			{ type: "plant", plot: 3, crop: "wheat" },
			{ kind: "coins", short: 1 },
		],
		[
			"the Level that unlocks it",
			{ ...newFarm, coins: 1_000 },
			{ type: "buyFacility", facility: 1 },
			{ kind: "locked", level: 3 },
		],
		[
			"the next tier to buy",
			{ ...newFarm, coins: 1_000, facilities: [ownedFacility(), null, null] },
			{ type: "buyTier", facility: 0, tier: 3 },
			{ kind: "order", what: "tier", next: 2 },
		],
		[
			"an action before the farm's time as unknown",
			{ ...newFarm, time: 5_000 },
			startFeed,
			{ kind: "unknown" },
		],
	] satisfies [string, FarmState, Action, unknown][])(
		"refuses with %s as data, and apply with the same sentence alone",
		(_name, farm, action, refusal) => {
			const applied = sim.apply(farm, action, 1_000);
			if (applied.ok) throw new Error("the rules accepted the action");

			expect(sim.attempt(farm, action, 1_000)).toEqual({ ...applied, refusal });
			expect(applied).toEqual({ ok: false, reason: applied.reason });
		},
	);
});
