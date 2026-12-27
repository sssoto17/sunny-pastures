import { describe, expect, expectTypeOf, it } from "vitest";

import { createSim, sliceContent } from "../../index.js";
import type { Action, FarmState, GiftAction } from "../../index.js";

const sim = createSim(sliceContent);

/** A new slice farm at 1 s holding `silo` and `barn` (both hold 50 goods, #83). */
const holding = (silo: FarmState["silo"], barn: FarmState["barn"]): FarmState => ({
	...sim.newFarm("farm-1"),
	time: 1_000,
	silo,
	barn,
});

const send = (goods: GiftAction["goods"]): GiftAction => ({ type: "sendGift", goods });
const claim = (goods: GiftAction["goods"]): GiftAction => ({ type: "claimGift", goods });

const farm = holding({ wheat: 10 }, { bread: 3, egg: 2 });
const gift = [
	{ good: "wheat", amount: 4 },
	{ good: "egg", amount: 2 },
];

describe.each([send, claim])("a gift action (%#: send, claim)", (act) => {
	it.each([
		["no goods", []],
		["coins as a good", [{ good: "coins", amount: 5 }]],
		["clovers as a good", [{ good: "clovers", amount: 1 }]],
		["a good the content doesn't hold", [{ good: "__proto__", amount: 1 }]],
		["an amount of 0", [{ good: "wheat", amount: 0 }]],
		["a negative amount", [{ good: "wheat", amount: -2 }]],
		["an amount that isn't whole", [{ good: "wheat", amount: 1.5 }]],
	])("is refused for %s, and the farm is unchanged (SHOULD-09.2)", (_, goods) => {
		const before = JSON.stringify(farm);
		const result = sim.apply(farm, act(goods), farm.time);

		expect(result.ok).toBe(false);
		expect(!result.ok && result.reason).toMatch(/\.$/);
		expect(JSON.stringify(farm)).toBe(before);
	});

	it("is refused for a coins-shaped payload: the type holds goods only (SHOULD-09.2)", () => {
		expectTypeOf<keyof GiftAction>().toEqualTypeOf<"type" | "goods">();
		// A logged action is JSON, so the rules refuse what the type can't hold.
		const payload = { type: act([]).type, coins: 100 } as unknown as Action;

		expect(sim.apply(farm, payload, farm.time).ok).toBe(false);
	});
});

describe("sending a gift", () => {
	it("removes exactly its goods from the silo and the barn, and nothing else (SHOULD-09.2)", () => {
		const result = sim.apply(farm, send(gift), farm.time);

		expect(result).toEqual({
			ok: true,
			state: { ...farm, silo: { wheat: 6 }, barn: { bread: 3 } },
		});
	});

	it("is refused when the farm doesn't hold all its goods, naming the short one (SHOULD-09.2)", () => {
		const short = [...gift, { good: "bread", amount: 4 }];

		expect(sim.apply(farm, send(short), farm.time)).toEqual({
			ok: false,
			reason: "The gift needs 4 bread, and the barn has 3.",
		});
	});
});

describe("claiming a gift", () => {
	it("adds exactly its goods to the silo and the barn, and nothing else (SHOULD-09.3)", () => {
		const result = sim.apply(farm, claim(gift), farm.time);

		expect(result).toEqual({
			ok: true,
			state: { ...farm, silo: { wheat: 14 }, barn: { bread: 3, egg: 4 } },
		});
	});

	it("is refused when the barn can't hold its goods, leaving the farm unchanged (SHOULD-09.3)", () => {
		const full = holding({ wheat: 10 }, { bread: 49 });
		const before = JSON.stringify(full);

		expect(sim.apply(full, claim(gift), full.time)).toEqual({
			ok: false,
			reason: "The barn has room for 1 more good, and the gift needs room for 2 egg.",
		});
		expect(JSON.stringify(full)).toBe(before);
	});

	it("is refused when the silo can't hold its goods (SHOULD-09.3)", () => {
		const full = holding({ wheat: 47 }, {});

		expect(sim.apply(full, claim(gift), full.time)).toEqual({
			ok: false,
			reason: "The silo has room for 3 more crops, and the gift needs room for 4 wheat.",
		});
	});

	it("counts every good of the gift against the same store", () => {
		const nearlyFull = holding({}, { bread: 47 });
		const twoEggs = [
			{ good: "egg", amount: 2 },
			{ good: "egg", amount: 2 },
		];

		expect(sim.apply(nearlyFull, claim(twoEggs), nearlyFull.time).ok).toBe(false);
	});
});
