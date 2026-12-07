import { describe, expect, it } from "vitest";

import { v2Content } from "../../content/index.js";
import { createSim } from "../../index.js";
import type { FarmState } from "../../index.js";
import { applyAllAt } from "./applyAll.js";
import { expectAccepted } from "./expectAccepted.js";

// Rules version 2's strawberries and strawberry cake (#861), written out rather than read from
// content. Strawberries: seed price 6, 600 s to grow, yield 2 for 3 XP, unlocked at Level 4 (60
// XP); farm-1's first yield draw has no bonus. Strawberry cake: bakery tier 3 (Level 5, 100 XP),
// 3 strawberries, 2 eggs and 1 cream make 1 cake in 900 s, 540 s at tier 3's 600 per mille, for 10
// XP. The board has 9 slots at Level 5 (MUST-04.1).
const sim = createSim(v2Content);
const level4 = 60;
const level5 = 100;
const growMs = 600_000;
const cakeMs = 540_000;
const bakery = 1;

const plant = { type: "plant", plot: 0, crop: "strawberries" } as const;
const harvest = { type: "harvest", plot: 0 } as const;
const buyBakery = { type: "buyFacility", facility: bakery } as const;
const buyTier2 = { type: "buyTier", facility: bakery, tier: 2 } as const;
const buyTier3 = { type: "buyTier", facility: bakery, tier: 3 } as const;
const startCake = { type: "startJob", facility: bakery, recipe: "strawberryCake" } as const;
const collect = { type: "collect", facility: bakery } as const;

/** A new version 2 farm with `xp` and `coins`. */
const farmWith = (xp: number, coins: number): FarmState => ({
	...sim.newFarm("farm-1"),
	xp,
	coins,
});

describe("growing strawberries", () => {
	it("is refused below Level 4, where content unlocks them (MUST-01.1, 01.5)", () => {
		expect(sim.apply(farmWith(level4 - 1, 50), plant, 0)).toEqual({
			ok: false,
			reason: "The crop strawberries isn't unlocked: it unlocks at Level 4, and you're at Level 3.",
		});
	});

	it("plants at Level 4 for 6 coins and harvests 2 after 600 s, not a ms before (MUST-01.2, 01.3)", () => {
		const planted = expectAccepted(sim.apply(farmWith(level4, 50), plant, 0));
		expect(planted.coins).toBe(44);
		expect(planted.plots[0]).toEqual({ status: "growing", crop: "strawberries", readyAt: growMs });

		expect(sim.apply(planted, harvest, growMs - 1)).toEqual({
			ok: false,
			reason: "Plot 1 isn't ready to harvest.",
		});
		const farm = expectAccepted(sim.apply(planted, harvest, growMs));
		expect(farm.silo).toEqual({ strawberries: 2 });
		expect(farm.xp).toBe(level4 + 3);
	});
});

describe("baking strawberry cake", () => {
	const stocked = (): FarmState => ({
		...farmWith(level5, 400),
		silo: { strawberries: 3 },
		barn: { egg: 2, cream: 1 },
	});

	it("is refused at bakery tier 2 (MUST-03.1, 03.2)", () => {
		const farm = applyAllAt(stocked(), [buyBakery, buyTier2], 0, sim);

		expect(sim.apply(farm, startCake, 0)).toEqual({
			ok: false,
			reason: "The bakery makes strawberryCake from tier 3, and it is at tier 2.",
		});
	});

	it("takes strawberries, eggs and cream at tier 3 and is collected after 540 s (MUST-03.1, 03.6)", () => {
		const started = applyAllAt(stocked(), [buyBakery, buyTier2, buyTier3, startCake], 0, sim);
		expect(started.silo).toEqual({});
		expect(started.barn).toEqual({});

		expect(sim.apply(started, collect, cakeMs - 1)).toEqual({
			ok: false,
			reason: "The bakery has no finished job to collect.",
		});
		const farm = applyAllAt(started, [collect], cakeMs, sim);
		expect(farm.barn).toEqual({ strawberryCake: 1 });
		expect(farm.xp).toBe(level5 + 10);
	});
});

describe("the order board at Level 5", () => {
	it("reaches 9 slots, the most MUST-04.1 allows", () => {
		expect(sim.advance(farmWith(level5, 0), 0).board).toHaveLength(9);
		expect(sim.advance(farmWith(level4, 0), 0).board).toHaveLength(7);
	});
});
