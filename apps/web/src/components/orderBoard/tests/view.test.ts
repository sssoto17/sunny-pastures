import { describe, expect, it } from "vitest";

import { currentContent, type OrderSlot } from "@sunny-pastures/sim";

import type { FarmStorage } from "@/client/store";

import { findDiscardWait, findSummary, listSlips } from "../view";

/** A store holding `silo` and `barn`, with room to spare. */
function store(silo: Record<string, number>, barn: Record<string, number> = {}): FarmStorage {
	return {
		silo: { goods: silo, used: 0, capacity: 100 },
		barn: { goods: barn, used: 0, capacity: 100 },
	};
}

function order(goods: Record<string, number>, coins = 28, xp = 5): OrderSlot {
	return {
		status: "open",
		order: { goods: Object.entries(goods).map(([good, amount]) => ({ good, amount })), coins, xp },
	};
}

const waiting: OrderSlot = { status: "empty", refillAt: 50_000 };

describe("listSlips", () => {
	it("keeps every slot in its own place, an empty one waiting for its refill", () => {
		const slips = listSlips([order({ wheat: 3 }), waiting], store({ wheat: 4 }));

		expect(slips.map((slip) => [slip.kind, slip.index])).toEqual([
			["order", 0],
			["waiting", 1],
		]);
		expect(slips[1]).toEqual({ kind: "waiting", index: 1, refillAt: 50_000 });
	});

	it("marks an order ready only when storage holds every good", () => {
		const slips = listSlips(
			[order({ wheat: 3, egg: 2 }), order({ wheat: 3, egg: 3 })],
			store({ wheat: 4 }, { egg: 2 }),
		);

		expect(slips.map((slip) => slip.kind === "order" && slip.isReady)).toEqual([true, false]);
		expect(slips.map((slip) => slip.kind === "order" && slip.label)).toEqual([
			"Order 1, ready to deliver",
			"Order 2",
		]);
	});

	it("gives each good its have/need, its tooltip and what a screen reader hears", () => {
		const [slip] = listSlips([order({ wheat: 2, egg: 3 })], store({ wheat: 5 }, { egg: 1 }));

		expect(slip?.kind === "order" && slip.goods).toEqual([
			{
				good: "wheat",
				have: 5,
				need: 2,
				isMet: true,
				tip: "Wheat",
				label: "Wheat. Have 5, need 2.",
			},
			{
				good: "egg",
				have: 1,
				need: 3,
				isMet: false,
				tip: "Missing 2 eggs",
				label: "Missing 2 eggs. Have 1, need 3.",
			},
		]);
	});

	it("carries the order's pay", () => {
		const [slip] = listSlips([order({ wheat: 1 }, 40, 7)], store({}));

		expect(slip?.kind === "order" && [slip.coins, slip.xp]).toEqual([40, 7]);
	});

	it("holds nothing before storage loads", () => {
		const [slip] = listSlips([order({ wheat: 1 })], null);

		expect(slip?.kind === "order" && [slip.isReady, slip.goods[0]?.have]).toEqual([false, 0]);
	});
});

describe("findSummary", () => {
	it("counts the orders ready to deliver", () => {
		const slips = listSlips(
			[order({ wheat: 1 }), order({ wheat: 1 }), waiting],
			store({ wheat: 1 }),
		);

		expect(findSummary(slips)).toEqual({ kind: "ready", count: 2 });
	});

	it("says none are ready while an order is open but short", () => {
		const slips = listSlips([order({ wheat: 9 }), waiting], store({ wheat: 1 }));

		expect(findSummary(slips)).toEqual({ kind: "none" });
	});

	it("names the soonest refill when every slot waits", () => {
		const slips = listSlips([waiting, { status: "empty", refillAt: 20_000 }], store({}));

		expect(findSummary(slips)).toEqual({ kind: "next", refillAt: 20_000 });
	});
});

describe("findDiscardWait", () => {
	it("reads the Level's discard wait from content", () => {
		const levels = currentContent.levels;

		expect(findDiscardWait(1)).toBe((levels[0]?.refillSeconds.discarded ?? -1) * 1000);
		expect(findDiscardWait(levels.length)).toBe(
			(levels.at(-1)?.refillSeconds.discarded ?? -1) * 1000,
		);
	});
});
