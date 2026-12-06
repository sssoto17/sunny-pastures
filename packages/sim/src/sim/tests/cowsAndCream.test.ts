import { describe, expect, it } from "vitest";

import { v2Content } from "../../content/index.js";
import { createSim } from "../../index.js";
import type { Action, FarmState } from "../../index.js";
import { applyAll } from "./applyAll.js";

// Rules version 2's cows and the dairy's cream (#859). The cow pen: 80 coins, 2 cows, cow feed
// becomes milk in 300 s for 2 XP each, unlocked at Level 4. The dairy: 80 coins, also at Level 4;
// at tier 1, 2 milk make 1 cream in 180 s for 3 XP. Written out rather than read from content.
const sim = createSim(v2Content);
const level4 = 60;
const milkMs = 300_000;
const creamMs = 180_000;
const cowPen = 1;
const dairy = 2;

const buyPen = { type: "buyPen", pen: cowPen } as const;
const feed = { type: "feed", pen: cowPen } as const;
const collectMilk = { type: "collectProducts", pen: cowPen } as const;
const buyDairy = { type: "buyFacility", facility: dairy } as const;
const startCream = { type: "startJob", facility: dairy, recipe: "cream" } as const;
const collectCream = { type: "collect", facility: dairy } as const;

/** Applies each action at `at` under version 2's rules; fails the test on a refusal. */
const applyAt = (farm: FarmState, actions: readonly Action[], at: number): FarmState =>
	applyAll(
		farm,
		actions.map((action) => [action, at]),
		sim,
	);

/** A new version 2 farm at Level 4 with 200 coins and `barn`. */
const farmAt4 = (barn: FarmState["barn"]): FarmState => ({
	...sim.newFarm("farm-1"),
	xp: level4,
	coins: 200,
	barn,
});

describe("the cow pen", () => {
	it("is refused below Level 4, where content unlocks it (spec decision 1)", () => {
		expect(sim.apply({ ...farmAt4({}), xp: 30 }, buyPen, 0)).toEqual({
			ok: false,
			reason: "The cowPen isn't unlocked: it unlocks at Level 4, and you're at Level 3.",
		});
	});

	it("is bought for 80 coins with 2 idle cows and an empty trough", () => {
		const farm = applyAt(farmAt4({}), [buyPen], 0);

		expect(farm.coins).toBe(120);
		expect(farm.pens[cowPen]).toEqual({
			trough: 0,
			animals: [{ status: "idle" }, { status: "idle" }],
			products: 0,
		});
	});

	it("refuses chicken feed: cows eat cow feed (MUST-02.1, 02.2)", () => {
		const farm = applyAt(farmAt4({ chickenFeed: 2 }), [buyPen], 0);

		expect(sim.apply(farm, feed, 0)).toEqual({
			ok: false,
			reason: "Feeding the cowPen needs 1 cowFeed, and the barn has 0.",
		});
	});

	it("takes cow feed from the barn, produces milk after 300 s, and collects it into the barn (MUST-02.1–02.4)", () => {
		const fed = applyAt(farmAt4({ cowFeed: 2 }), [buyPen, feed], 0);
		expect(fed.barn).toEqual({ cowFeed: 1 });

		expect(sim.apply(fed, collectMilk, milkMs - 1)).toEqual({
			ok: false,
			reason: "The cowPen has nothing to collect.",
		});
		const farm = applyAt(fed, [collectMilk], milkMs);
		expect(farm.barn).toEqual({ cowFeed: 1, milk: 1 });
		expect(farm.pens[cowPen]?.products).toBe(0);
		expect(farm.xp).toBe(level4 + 2);
	});
});

describe("the dairy", () => {
	it("is bought at Level 4 for 80 coins (spec decision 1)", () => {
		expect(applyAt(farmAt4({}), [buyDairy], 0).coins).toBe(120);
	});

	it("takes 2 milk at tier 1 and puts 1 cream in the barn when collected (MUST-03.1, 03.4)", () => {
		const started = applyAt(farmAt4({ milk: 3 }), [buyDairy, startCream], 0);
		expect(started.barn).toEqual({ milk: 1 });

		expect(sim.apply(started, collectCream, creamMs - 1)).toEqual({
			ok: false,
			reason: "The dairy has no finished job to collect.",
		});
		const farm = applyAt(started, [collectCream], creamMs);
		expect(farm.barn).toEqual({ milk: 1, cream: 1 });
		expect(farm.xp).toBe(level4 + 3);
	});
});
