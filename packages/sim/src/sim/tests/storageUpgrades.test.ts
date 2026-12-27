import { describe, expect, it } from "vitest";

import { createSim, currentContent } from "../../index.js";
import type { Action, FarmState } from "../../index.js";
import { expectAccepted } from "./expectAccepted.js";

// The current rules version's storage upgrades (#866), written out rather than read from content:
// each store from 50 to 75 for 60 coins, then to 100 for 150; the barn's steps at Levels 5 and
// 11, the silo's at Levels 8 and 13 (#1533).
const sim = createSim(currentContent);
const level = { 2: 8, 5: 75, 13: 950 } as const;
const upgradeBarn: Action = { type: "upgradeStorage", store: "barn" };
const upgradeSilo: Action = { type: "upgradeStorage", store: "silo" };

const farmAt = (xp: number, coins: number, more: Partial<FarmState> = {}): FarmState => ({
	...sim.newFarm("farm-1"),
	xp,
	coins,
	...more,
});

describe("upgrading a store (MUST-06.4)", () => {
	it("raises the barn's capacity for the step's price", () => {
		const farm = expectAccepted(sim.apply(farmAt(level[5], 60), upgradeBarn, 0));

		expect(farm.coins).toBe(0);
		expect(farm.barnCapacity).toBe(75);
		expect(farm.siloCapacity).toBeUndefined();
	});

	it("buys the silo's steps in order, each at its price", () => {
		const once = expectAccepted(sim.apply(farmAt(level[13], 210), upgradeSilo, 0));
		const twice = expectAccepted(sim.apply(once, upgradeSilo, 0));

		expect([once.siloCapacity, twice.siloCapacity]).toEqual([75, 100]);
		expect(twice.coins).toBe(0);
	});

	it("is refused while no Level the farm has reached unlocks the step", () => {
		const result = sim.attempt(farmAt(level[5], 500), upgradeSilo, 0);

		expect(result).toMatchObject({ ok: false, refusal: { kind: "locked", level: 8 } });
	});

	it("is refused at the last step", () => {
		const result = sim.attempt(farmAt(level[13], 500, { barnCapacity: 100 }), upgradeBarn, 0);

		expect(result).toMatchObject({ ok: false, refusal: { kind: "maxed" } });
	});

	it("is refused short of coins", () => {
		const result = sim.attempt(farmAt(level[5], 59), upgradeBarn, 0);

		expect(result).toMatchObject({ ok: false, refusal: { kind: "coins", short: 1 } });
	});

	it("is refused for a store content doesn't have", () => {
		const shed = { type: "upgradeStorage", store: "shed" } as unknown as Action;

		expect(sim.attempt(farmAt(level[13], 500), shed, 0)).toMatchObject({ ok: false });
	});
});

describe("a bought capacity (MUST-06.4)", () => {
	const ripe = { status: "growing", crop: "wheat", readyAt: 0 } as const;
	const fullSilo = (more: Partial<FarmState>) =>
		farmAt(level[2], 0, { silo: { wheat: 50 }, plots: [ripe], ...more });

	it("takes a harvest the content's capacity has no room for", () => {
		const harvest: Action = { type: "harvest", plot: 0 };

		expect(sim.attempt(fullSilo({}), harvest, 0)).toMatchObject({ refusal: { kind: "room" } });
		expect(sim.apply(fullSilo({ siloCapacity: 75 }), harvest, 0).ok).toBe(true);
	});

	it("takes a pen's products the content's capacity has no room for", () => {
		const idle = { status: "idle" } as const;
		const pen = { trough: 0, animals: [idle, idle, idle], products: 2 };
		const fullBarn = (more: Partial<FarmState>) =>
			farmAt(level[2], 0, { barn: { bread: 50 }, pens: [pen, null], ...more });
		const collect: Action = { type: "collectProducts", pen: 0 };

		expect(sim.attempt(fullBarn({}), collect, 0)).toMatchObject({ refusal: { kind: "room" } });
		expect(expectAccepted(sim.apply(fullBarn({ barnCapacity: 75 }), collect, 0)).barn).toEqual({
			bread: 50,
			egg: 2,
		});
	});
});
