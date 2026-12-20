import { describe, expect, it } from "vitest";

import type { FarmState, OrderSlot } from "@sunny-pastures/sim";

import { clientSim } from "@/client/sim";
import type { FarmStorage } from "@/client/store";

import {
	findFirstPick,
	findGoodDetails,
	findOffer,
	findStoreDetails,
	listGrid,
	listStoreCards,
} from "../view";

const newFarm = clientSim.newFarm("farm-storage-view");

/** A new farm with `change` over it; Level 2 at 10 XP, 4 at 60 and 5 at 100. */
function farm(change: Partial<FarmState>): FarmState {
	return { ...newFarm, ...change };
}

/** A store holding `silo` and `barn`, `used` counted, at the capacities given. */
function storage(
	silo: Record<string, number>,
	barn: Record<string, number> = {},
	capacity = { silo: 50, barn: 75 },
): FarmStorage {
	const sum = (goods: Record<string, number>) => Object.values(goods).reduce((a, b) => a + b, 0);
	return {
		silo: { goods: silo, used: sum(silo), capacity: capacity.silo },
		barn: { goods: barn, used: sum(barn), capacity: capacity.barn },
	};
}

function order(goods: Record<string, number>): OrderSlot {
	return {
		status: "open",
		order: {
			goods: Object.entries(goods).map(([good, amount]) => ({ good, amount })),
			coins: 9,
			xp: 2,
		},
	};
}

describe("findOffer", () => {
	it("offers the store's next step with its price, from the sim, while it can be bought", () => {
		expect(findOffer(farm({ xp: 10, coins: 60 }), "barn")).toEqual({
			kind: "step",
			price: 60,
			from: 50,
			to: 75,
			reason: null,
			label: "Upgrade the barn to hold 75 for 60 coins",
		});
	});

	it("says in words why a locked or short step can't be bought", () => {
		expect(findOffer(farm({ xp: 0, coins: 500 }), "barn")).toMatchObject({
			reason: "Reach Level 2 to unlock",
			label: "Upgrade the barn to hold 75 for 60 coins: Reach Level 2 to unlock",
		});
		expect(findOffer(farm({ xp: 60, coins: 38, barnCapacity: 75 }), "barn")).toMatchObject({
			price: 150,
			from: 75,
			to: 100,
			reason: "Needs 112 more coins.",
		});
	});

	it("has no step once the store holds as much as it can", () => {
		expect(findOffer(farm({ xp: 100, barnCapacity: 100 }), "barn")).toEqual({ kind: "max" });
	});
});

describe("listStoreCards", () => {
	const offer = (reason: string | null) =>
		({ kind: "step", price: 150, from: 75, to: 100, reason, label: "Upgrade" }) as const;

	it("shows the barn, then the silo, each with n / cap and its upgrade for a screen reader", () => {
		const cards = listStoreCards(storage({ wheat: 20 }, { egg: 9 }), {
			barn: offer(null),
			silo: offer(null),
		});

		expect(cards.map((card) => [card.id, card.name, card.value, card.valueLabel])).toEqual([
			["barn", "Barn", "9 / 75", "9 of 75"],
			["silo", "Silo", "20 / 50", "20 of 50"],
		]);
		expect(cards[0]?.label).toBe("Barn, 9 of 75. Upgrade");
	});

	it("turns the ↑ barn red only when the store is full and its upgrade can be bought now", () => {
		const full = storage({ wheat: 50 }, { egg: 75 });
		const marks = (barn: string | null, silo: string | null) =>
			listStoreCards(full, { barn: offer(barn), silo: offer(silo) }).map((card) => card.mark);

		expect(marks(null, "Needs 5 more coins.")).toEqual(["hot", "faded"]);
		expect(marks("Reach Level 4 to unlock", null)).toEqual(["faded", "hot"]);
		expect(
			listStoreCards(storage({ wheat: 49 }), { barn: offer(null), silo: offer(null) }).map(
				(card) => card.mark,
			),
		).toEqual(["quiet", "quiet"]);
	});

	it("shows a tick when the store is fully upgraded", () => {
		const cards = listStoreCards(storage({}), { barn: { kind: "max" }, silo: offer(null) });

		expect(cards[0]).toMatchObject({ mark: "done", label: "Barn, 0 of 75. Fully upgraded" });
	});
});

describe("listGrid", () => {
	it("shows only what a new farm can make, faded with 0 when it has none (#1146, state empty)", () => {
		expect(listGrid(storage({}), 1)).toEqual([
			{ id: "wheat", name: "Wheat", count: 0, store: "silo", label: "Wheat: 0" },
		]);
	});

	it("adds each good as its Level unlocks it, in production order, with the store that keeps it", () => {
		expect(listGrid(storage({ wheat: 4 }, { egg: 9 }), 2).map((good) => good.id)).toEqual([
			"wheat",
			"chickenFeed",
			"egg",
		]);
		expect(listGrid(storage({}), 4).map((good) => good.id)).toEqual([
			"wheat",
			"corn",
			"strawberries",
			"chickenFeed",
			"cowFeed",
			"egg",
			"milk",
			"bread",
			"cookies",
			"cream",
		]);
		expect(listGrid(storage({}), 2).find((good) => good.id === "egg")?.store).toBe("barn");
	});

	it("keeps a good the farm holds though its Level isn't reached, and one content doesn't name", () => {
		expect(listGrid(storage({}, { bread: 2, jam: 1 }), 1).map((good) => good.label)).toEqual([
			"Wheat: 0",
			"Bread: 2",
			"jam: 1",
		]);
	});
});

describe("findFirstPick", () => {
	it("picks the first good the farm holds, or the grid's first when it holds none", () => {
		expect(findFirstPick(listGrid(storage({}, { egg: 3 }), 2))).toEqual({
			kind: "good",
			id: "egg",
		});
		expect(findFirstPick(listGrid(storage({}), 2))).toEqual({ kind: "good", id: "wheat" });
	});
});

describe("findGoodDetails", () => {
	it("says where a good comes from, what it makes at the farm's Level and what the orders ask", () => {
		const details = findGoodDetails("wheat", storage({ wheat: 4 }), 3, [
			order({ wheat: 2 }),
			order({ wheat: 4, egg: 1 }),
			{ status: "empty", refillAt: 9 },
		]);

		expect(details).toEqual({
			id: "wheat",
			name: "Wheat",
			count: 4,
			origin: "From a plot, kept in the silo",
			feeds: null,
			makes: [
				{ id: "chickenFeed", name: "Chicken feed" },
				{ id: "bread", name: "Bread" },
			],
			orders: { tone: "short", words: "Ask for 6, you need 2 more" },
		});
	});

	it("says which animals a feed feeds, and when the farm has enough for the orders", () => {
		const details = findGoodDetails("chickenFeed", storage({}, { chickenFeed: 6 }), 2, [
			order({ chickenFeed: 3 }),
		]);

		expect(details).toMatchObject({
			origin: "From the feed mill, kept in the barn",
			feeds: "The chickens",
			makes: [],
			orders: { tone: "ok", words: "Ask for 3, you have enough" },
		});
	});

	it("says no order asks for a good now, or yet for one orders never ask for", () => {
		expect(findGoodDetails("egg", storage({}), 2, []).orders).toEqual({
			tone: "none",
			words: "None ask for it now",
		});
		expect(findGoodDetails("cookies", storage({}), 4, []).orders.words).toBe("None ask for it yet");
	});
});

describe("findStoreDetails", () => {
	it("shows the store's fill, what lands there and its upgrade", () => {
		const offer = { kind: "max" } as const;

		expect(findStoreDetails("silo", storage({ wheat: 7 }), offer)).toEqual({
			id: "silo",
			name: "Silo",
			value: "7 / 50",
			contents: "The crops you harvest land here.",
			offer,
		});
	});
});
