import { describe, expect, it } from "vitest";

import { v2Content } from "../../content/index.js";
import { createSim } from "../../index.js";
import type { Action, FarmState } from "../../index.js";
import { applyAllAt } from "./applyAll.js";

// Rules version 2's butter and cheese (#860). The dairy (80 coins, Level 4) goes to tier 2 for 160
// coins and tier 3 for 320, both unlocked at Level 5. At tier 2, 2 cream make 1 butter in 240 s,
// 192 s at tier 2's 800 per mille, for 5 XP; at tier 3, 3 milk make 1 cheese in 600 s, 360 s at
// tier 3's 600 per mille, for 7 XP. Written out rather than read from content.
const sim = createSim(v2Content);
const level5 = 100;
const butterMs = 192_000;
const cheeseMs = 360_000;
const dairy = 2;

const buyDairy = { type: "buyFacility", facility: dairy } as const;
const buyTier2 = { type: "buyTier", facility: dairy, tier: 2 } as const;
const buyTier3 = { type: "buyTier", facility: dairy, tier: 3 } as const;
const startButter = { type: "startJob", facility: dairy, recipe: "butter" } as const;
const startCheese = { type: "startJob", facility: dairy, recipe: "cheese" } as const;
const collect = { type: "collect", facility: dairy } as const;

/** Applies each action at `at` under version 2's rules; fails the test on a refusal. */
const applyAt = (farm: FarmState, actions: readonly Action[], at: number): FarmState =>
	applyAllAt(farm, actions, at, sim);

/** A new version 2 farm at Level 5 with 600 coins and `barn`. */
const farmAt5 = (barn: FarmState["barn"]): FarmState => ({
	...sim.newFarm("farm-1"),
	xp: level5,
	coins: 600,
	barn,
});

describe("the dairy's butter", () => {
	it("is refused at dairy tier 1 (MUST-03.1, 03.2)", () => {
		const farm = applyAt(farmAt5({ cream: 2 }), [buyDairy], 0);

		expect(sim.apply(farm, startButter, 0)).toEqual({
			ok: false,
			reason: "The dairy makes butter from tier 2, and it is at tier 1.",
		});
	});

	it("buys dairy tier 2 for 160 coins and starts a butter job from 2 cream (MUST-03.1, 06.2)", () => {
		const upgraded = applyAt(farmAt5({ cream: 3 }), [buyDairy, buyTier2], 0);
		expect(upgraded.coins).toBe(600 - 80 - 160);

		const started = applyAt(upgraded, [startButter], 0);
		expect(started.barn).toEqual({ cream: 1 });

		expect(sim.apply(started, collect, butterMs - 1)).toEqual({
			ok: false,
			reason: "The dairy has no finished job to collect.",
		});
		const farm = applyAt(started, [collect], butterMs);
		expect(farm.barn).toEqual({ cream: 1, butter: 1 });
		expect(farm.xp).toBe(level5 + 5);
	});
});

describe("the dairy's cheese", () => {
	it("is refused at dairy tier 2 (MUST-03.1, 03.2)", () => {
		const farm = applyAt(farmAt5({ milk: 3 }), [buyDairy, buyTier2], 0);

		expect(sim.apply(farm, startCheese, 0)).toEqual({
			ok: false,
			reason: "The dairy makes cheese from tier 3, and it is at tier 2.",
		});
	});

	it("is made from 3 milk at dairy tier 3 (MUST-03.1, 06.2)", () => {
		const started = applyAt(farmAt5({ milk: 3 }), [buyDairy, buyTier2, buyTier3, startCheese], 0);
		expect(started.coins).toBe(600 - 80 - 160 - 320);
		expect(started.barn).toEqual({});

		const farm = applyAt(started, [collect], cheeseMs);
		expect(farm.barn).toEqual({ cheese: 1 });
		expect(farm.xp).toBe(level5 + 7);
	});
});
