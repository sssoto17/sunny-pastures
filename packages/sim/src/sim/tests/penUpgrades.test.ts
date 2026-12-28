import { describe, expect, it } from "vitest";

import { createSim, currentContent, sliceContent } from "../../index.js";
import type { Action, FarmState } from "../../index.js";
import { expectAccepted } from "./expectAccepted.js";

// The current rules version's pen upgrades (#862, #1533), written out rather than read from content:
// the chicken pen's trough steps cost 40 coins (5 portions, Level 4) and 80 (10, Level 10), and its
// animal steps 50 (Level 6) and 100 (Level 12).
const sim = createSim(currentContent);
const layMs = 180_000;
const level = { 3: 30, 4: 50, 6: 105, 9: 270, 10: 380, 12: 700, 14: 1300, 15: 1700 } as const;

const upgradeTrough: Action = { type: "upgradeTrough", pen: 0 };
const addAnimal: Action = { type: "addAnimal", pen: 0 };
const buy: Action = { type: "buyPen", pen: 0 };
const feed: Action = { type: "feed", pen: 0 };

/** Applies each action at `at` in turn; fails the test on a refusal. */
function applyAll(farm: FarmState, actions: readonly Action[], at: number): FarmState {
	let current = farm;
	for (const action of actions) current = expectAccepted(sim.apply(current, action, at));
	return current;
}

/** A farm with the chicken pen bought, at `xp`, with `coins` left and `feedHeld` chicken feed. */
const withPen = (xp: number, coins: number, feedHeld = 0): FarmState =>
	applyAll(
		{ ...sim.newFarm("farm-1"), xp, coins: coins + 30, barn: { chickenFeed: feedHeld } },
		[buy],
		0,
	);

/** The same with the cow pen, which costs 80 coins. */
const withCows = (xp: number, coins: number): FarmState =>
	applyAll({ ...sim.newFarm("farm-1"), xp, coins: coins + 80 }, [{ ...buy, pen: 1 }], 0);
const upgradeCowTrough: Action = { type: "upgradeTrough", pen: 1 };
const addCow: Action = { type: "addAnimal", pen: 1 };

const idle = { status: "idle" } as const;
const producing = (readyAt: number) => ({ status: "producing", readyAt }) as const;

describe("upgrading a pen's trough (MUST-06.3)", () => {
	it("raises its capacity for the step's price", () => {
		const farm = applyAll(withPen(level[4], 40), [upgradeTrough], 1_000);

		expect(farm.coins).toBe(0);
		expect(farm.pens[0]).toEqual({
			trough: 0,
			troughCapacity: 5,
			animals: [idle, idle, idle],
			products: 0,
		});
	});

	it("lets one feeding feed several products (MUST-02.3)", () => {
		const farm = applyAll(withPen(level[4], 40, 6), [upgradeTrough, feed], 1_000);

		expect(farm.barn).toEqual({ chickenFeed: 1 });
		expect(sim.advance(farm, 1_000 + 2 * layMs).pens[0]?.products).toBe(5);
	});
});

describe("adding an animal to a pen (MUST-06.3)", () => {
	it("adds an idle animal for the step's price", () => {
		const farm = applyAll(withPen(level[6], 50), [addAnimal], 1_000);

		expect(farm.coins).toBe(0);
		expect(farm.pens[0]?.animals).toEqual([idle, idle, idle, idle]);
	});

	it("gives an animal that produces on its own (MUST-02.3)", () => {
		const busy = applyAll(withPen(level[6], 50, 4), [feed, feed, feed], 0);
		const farm = applyAll(busy, [addAnimal, feed], 1_000);

		expect(farm.pens[0]?.animals[3]).toEqual(producing(1_000 + layMs));
		expect(sim.advance(farm, 1_000 + layMs).pens[0]?.products).toBe(4);
	});
});

describe("a cow pen's cows (#1553)", () => {
	it("starts with one, sells a second for 100 coins and a third for 130, each giving milk", () => {
		const one = withCows(level[14], 230);
		expect(one.pens[1]?.animals).toEqual([idle]);

		const two = applyAll(one, [addCow], 0);
		expect(two.coins).toBe(130);

		const feedCows: Action = { type: "feed", pen: 1 };
		const fed = applyAll(
			{ ...two, barn: { cowFeed: 3 } },
			[addCow, feedCows, feedCows, feedCows],
			0,
		);
		expect(fed.coins).toBe(0);
		expect(sim.advance(fed, 300_000).pens[1]?.products).toBe(3);
	});
});

describe("a pen upgrade and production in progress (MUST-06.7)", () => {
	it("leaves every product already in progress at its finish time", () => {
		const busy = applyAll(withPen(level[6], 130, 3), [feed, feed, feed], 0);
		const farm = applyAll(busy, [upgradeTrough, addAnimal], 5_000);

		expect(farm.pens[0]?.animals.slice(0, 3)).toEqual(busy.pens[0]?.animals);
	});
});

describe("a refused pen upgrade", () => {
	const maxed = (): FarmState =>
		applyAll(withPen(level[12], 270), [upgradeTrough, upgradeTrough, addAnimal, addAnimal], 0);

	it.each([
		[
			"before its Level",
			() => withPen(level[3], 100),
			upgradeTrough,
			"The chickenPen's trough upgrade 1 isn't unlocked: it unlocks at Level 4, and you're at Level 3.",
		],
		[
			"for an animal before its Level",
			() => withPen(level[4], 100),
			addAnimal,
			"The chickenPen's animal 4 isn't unlocked: it unlocks at Level 6, and you're at Level 4.",
		],
		[
			"for trough step 2 before its Level",
			() => applyAll(withPen(level[6], 140), [upgradeTrough], 0),
			upgradeTrough,
			"The chickenPen's trough upgrade 2 isn't unlocked: it unlocks at Level 10, and you're at Level 6.",
		],
		[
			"with too few coins",
			() => withPen(level[6], 49),
			addAnimal,
			"The chickenPen's animal 4 costs 50 coins, and the farm has 49.",
		],
		[
			"for a trough with too few coins",
			() => withPen(level[4], 39),
			upgradeTrough,
			"The chickenPen's trough upgrade 1 costs 40 coins, and the farm has 39.",
		],
		[
			"at its largest trough",
			maxed,
			upgradeTrough,
			"The chickenPen's trough is as large as it gets.",
		],
		["at its most animals", maxed, addAnimal, "The chickenPen holds as many animals as it can."],
		[
			"for a pen not bought",
			() => ({ ...sim.newFarm("farm-1"), xp: level[15], coins: 500 }),
			addAnimal,
			"The chickenPen isn't bought.",
		],
		// The cow pen's steps (#1502): the trough's at Levels 9 and 15, a second cow at Level 10 and
		// a third at Level 14 (#1553).
		[
			"for the cow pen's trough step 2 before its Level",
			() => applyAll(withCows(level[9], 300), [upgradeCowTrough], 0),
			upgradeCowTrough,
			"The cowPen's trough upgrade 2 isn't unlocked: it unlocks at Level 15, and you're at Level 9.",
		],
		[
			"for a second cow before its Level",
			() => withCows(level[9], 100),
			addCow,
			"The cowPen's animal 2 isn't unlocked: it unlocks at Level 10, and you're at Level 9.",
		],
		[
			"for a second cow with too few coins",
			() => withCows(level[10], 99),
			addCow,
			"The cowPen's animal 2 costs 100 coins, and the farm has 99.",
		],
		[
			"for a third cow before its Level",
			() => applyAll(withCows(level[10], 230), [addCow], 0),
			addCow,
			"The cowPen's animal 3 isn't unlocked: it unlocks at Level 14, and you're at Level 10.",
		],
		[
			"for the cow pen's trough with too few coins",
			() => withCows(level[9], 99),
			upgradeCowTrough,
			"The cowPen's trough upgrade 1 costs 100 coins, and the farm has 99.",
		],
		[
			"for a fourth cow",
			() => applyAll(withCows(level[14], 900), [addCow, addCow], 0),
			addCow,
			"The cowPen holds as many animals as it can.",
		],
		[
			"at the cow pen's largest trough",
			() => applyAll(withCows(level[15], 300), [upgradeCowTrough, upgradeCowTrough], 0),
			upgradeCowTrough,
			"The cowPen's trough is as large as it gets.",
		],
	])("is refused %s and leaves the farm unchanged (MUST-14.6)", (_name, build, action, reason) => {
		const farm = build();
		const before: unknown = JSON.parse(JSON.stringify(farm));

		expect(sim.apply(farm, action, 1_000)).toEqual({ ok: false, reason });
		expect(farm).toEqual(before);
	});

	it("is refused under rules version 1, which has no pen upgrades (ADR-0006, section 8)", () => {
		const v1 = createSim(sliceContent);
		const farm = expectAccepted(
			v1.apply({ ...v1.newFarm("farm-1"), xp: level[15], coins: 500 }, buy, 0),
		);

		expect(v1.apply(farm, upgradeTrough, 0)).toEqual({
			ok: false,
			reason: "The chickenPen's trough is as large as it gets.",
		});
	});
});
