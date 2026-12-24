import { describe, expect, it } from "vitest";

import { v7Content } from "../../content/index.js";
import { createSim } from "../../index.js";
import type { Action, FarmState } from "../../index.js";
import { applyAllAt } from "./applyAll.js";

// Rules version 7's cow pen upgrades (#1502), written out rather than read from content: trough
// steps of 100 coins (2 portions, Level 4) and 200 (3 portions, Level 5), and one animal step of 130
// (Level 5). The pen costs 80 coins and starts with 2 cows and a trough of 1.
const sim = createSim(v7Content);
const milkMs = 300_000;
const level = { 4: 60, 5: 100 } as const;

const upgradeTrough: Action = { type: "upgradeTrough", pen: 1 };
const addAnimal: Action = { type: "addAnimal", pen: 1 };
const feed: Action = { type: "feed", pen: 1 };

/** Applies each action at `at` under version 7's rules; fails the test on a refusal. */
const applyAt = (farm: FarmState, actions: readonly Action[], at: number): FarmState =>
	applyAllAt(farm, actions, at, sim);

/** A farm with the cow pen bought, at `xp`, with `coins` left and `cowFeed` in the barn. */
const withPen = (xp: number, coins: number, cowFeed = 0): FarmState =>
	applyAt(
		{ ...sim.newFarm("farm-1"), xp, coins: coins + 80, barn: { cowFeed } },
		[{ type: "buyPen", pen: 1 }],
		0,
	);

describe("the cow pen's upgrades (MUST-06.3, #1502)", () => {
	it("sells a trough of 2 at Level 4, then one of 3 at Level 5", () => {
		const first = applyAt(withPen(level[4], 100), [upgradeTrough], 0);
		expect(first.coins).toBe(0);
		expect(first.pens[1]?.troughCapacity).toBe(2);

		const second = applyAt({ ...first, xp: level[5], coins: 200 }, [upgradeTrough], 0);
		expect(second.coins).toBe(0);
		expect(second.pens[1]?.troughCapacity).toBe(3);
	});

	it("sells a third cow at Level 5, which gives milk on its own (MUST-02.3)", () => {
		const farm = applyAt(withPen(level[5], 130, 3), [addAnimal, feed, feed, feed], 0);

		expect(farm.coins).toBe(0);
		expect(sim.advance(farm, milkMs).pens[1]?.products).toBe(3);
	});

	it("doubles what a filled pen makes while the player is away: 6 milk, not 3", () => {
		const fill = [feed, feed, feed];
		const plain = applyAt(withPen(level[5], 0, 9), fill, 0);
		const upgraded = applyAt(
			withPen(level[5], 430, 9),
			[upgradeTrough, upgradeTrough, addAnimal, feed, feed],
			0,
		);

		expect(sim.advance(plain, 10 * milkMs).pens[1]?.products).toBe(3);
		expect(sim.advance(upgraded, 10 * milkMs).pens[1]?.products).toBe(6);
	});

	it.each([
		[
			"a second trough step before Level 5",
			() => applyAt(withPen(level[4], 300), [upgradeTrough], 0),
			upgradeTrough,
			"The cowPen's trough upgrade 2 isn't unlocked: it unlocks at Level 5, and you're at Level 4.",
		],
		[
			"a third cow before Level 5",
			() => withPen(level[4], 130),
			addAnimal,
			"The cowPen's animal 3 isn't unlocked: it unlocks at Level 5, and you're at Level 4.",
		],
		[
			"a trough step with too few coins",
			() => withPen(level[4], 99),
			upgradeTrough,
			"The cowPen's trough upgrade 1 costs 100 coins, and the farm has 99.",
		],
		[
			"a third trough step",
			() => applyAt(withPen(level[5], 900), [upgradeTrough, upgradeTrough], 0),
			upgradeTrough,
			"The cowPen's trough is as large as it gets.",
		],
		[
			"a fourth cow",
			() => applyAt(withPen(level[5], 900), [addAnimal], 0),
			addAnimal,
			"The cowPen holds as many animals as it can.",
		],
	])("refuses %s and leaves the farm unchanged (MUST-14.6)", (_name, build, action, reason) => {
		const farm = build();
		const before: unknown = JSON.parse(JSON.stringify(farm));

		expect(sim.apply(farm, action, 1_000)).toEqual({ ok: false, reason });
		expect(farm).toEqual(before);
	});
});
