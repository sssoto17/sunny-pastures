import { describe, expect, it } from "vitest";

import { currentContent, sliceContent } from "../../index.js";
import { orderTerms } from "./orderTerms.js";
import { richContent } from "./richContent.js";
import { readTerms } from "./terms.js";

// The approved numbers written out rather than read from content (#1429), so the properties' tables
// can't follow a wrong reading of it: the Level table and plot prices (admin, 11 Nov, #83), the
// facilities (#84), tiers and cookies (#85), the chicken pen (#86), the board (#87), the add-ons
// (#88), and the pen upgrades (#862) and barn steps (#866) of the content that reaches every Level.
describe("readTerms", () => {
	const terms = readTerms(sliceContent);

	it("reads the slice's Levels, plots and board as approved", () => {
		expect([0, 9, 10, 30, 60, 99, 100].map(terms.levelAt)).toEqual([1, 1, 2, 3, 4, 4, 5]);
		expect([0, 10, 30, 60, 100].map(terms.paidAt)).toEqual([0, 20, 50, 90, 140]);
		expect(terms.mostPlots).toEqual([6, 8, 10, 12, 14]);
		expect(terms.plotPrices).toEqual([20, 30, 45, 67, 100, 150, 225, 337]);
		expect(terms.boardSlots).toEqual([3, 4, 5, 6, 7]);
		expect(terms.deliveredMs).toEqual([120_000, 120_000, 90_000, 90_000, 60_000]);
		expect(terms.discardedMs).toEqual([300_000, 300_000, 240_000, 240_000, 180_000]);
		expect(terms.orders).toEqual(orderTerms);
	});

	it("reads the slice's facilities, add-ons and recipes as approved", () => {
		expect(terms.tiers).toEqual([
			[
				{ price: 30, level: 2, slots: 2 },
				{ price: 60, level: 3, slots: 3 },
				{ price: 120, level: 5, slots: 3 },
			],
			[
				{ price: 50, level: 3, slots: 2 },
				{ price: 100, level: 4, slots: 3 },
				{ price: 200, level: 5, slots: 3 },
			],
		]);
		expect(terms.addOns).toEqual({
			loop: { price: 80, level: 5 },
			collector: { price: 60, level: 4 },
		});
		const recipes = [...terms.recipes].map(([id, { facility, tier, ms, xp }]) => [
			...[id, facility, tier, xp],
			...ms,
		]);
		expect(recipes).toEqual([
			["chickenFeed", 0, 1, 1, 60_000, 48_000, 36_000],
			["bread", 1, 1, 2, 300_000, 240_000, 180_000],
			["cookies", 1, 2, 5, 500_000, 400_000, 300_000],
		]);
		expect([...terms.recipes.values()].map(({ inputs, output }) => [inputs, output])).toEqual([
			[[{ good: "wheat", amount: 2 }], { good: "chickenFeed", amount: 2 }],
			[[{ good: "wheat", amount: 3 }], { good: "bread", amount: 1 }],
			[
				[
					{ good: "wheat", amount: 2 },
					{ good: "egg", amount: 2 },
				],
				{ good: "cookies", amount: 1 },
			],
		]);
	});

	it("reads the chicken pen, its upgrades and the barn's steps as approved", () => {
		const rich = readTerms(richContent);

		expect(terms.pens).toEqual([{ ...rich.pens[0], troughSteps: [], animalSteps: [] }]);
		expect(rich.pens).toEqual([
			{
				...{ price: 30, level: 2, animals: 3, layMs: 180_000, xp: 1, troughCapacity: 1 },
				...{ feed: "chickenFeed", product: "egg" },
				troughSteps: [
					{ price: 40, level: 3, capacity: 5 },
					{ price: 80, level: 5, capacity: 10 },
				],
				animalSteps: [
					{ price: 50, level: 4 },
					{ price: 100, level: 5 },
				],
			},
		]);
		expect(terms.stores).toEqual({
			silo: { capacity: 50, steps: [] },
			barn: { capacity: 50, steps: [] },
		});
		expect(rich.stores.barn.steps).toEqual([
			{ price: 30, level: 2, capacity: 6 },
			{ price: 60, level: 4, capacity: 8 },
		]);
		// 61 s of chicken feed, rounded down to whole seconds at tiers 2 and 3 (D16).
		expect(rich.recipes.get("chickenFeed")?.ms).toEqual([61_000, 48_000, 36_000]);
	});

	it("reads a facility's first job time where the content has one, as approved (admin, 22 Dec, #1439)", () => {
		const first = [...readTerms(currentContent).recipes].filter(
			([, { firstMs }]) => firstMs !== null,
		);
		expect(first.map(([id, { firstMs }]) => [id, firstMs])).toEqual([["chickenFeed", 15_000]]);
		expect([...terms.recipes.values()].every(({ firstMs }) => firstMs === null)).toBe(true);
	});
});
