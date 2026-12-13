import { describe, expect, it } from "vitest";

import { listNeeds } from "@/client/store";
import { formatTimeLeft, nameGood } from "@/components/words";

import { findShortfall } from "../goods";

describe("formatTimeLeft", () => {
	it("rounds the board's countdowns up to the second and drops zero parts", () => {
		expect(formatTimeLeft(300_000)).toBe("5 min");
		expect(formatTimeLeft(239_001)).toBe("4 min");
		expect(formatTimeLeft(59_500)).toBe("1 min");
		expect(formatTimeLeft(45_000)).toBe("45 s");
		expect(formatTimeLeft(3_605_000)).toBe("1 h");
	});

	it("never goes below 0 s", () => {
		expect(formatTimeLeft(1_000 - 5_000)).toBe("0 s");
	});
});

describe("findShortfall", () => {
	it("names every short good, joined as a sentence", () => {
		const needs = [
			{ good: "wheat", amount: 2, have: 0 },
			{ good: "egg", amount: 3, have: 0 },
			{ good: "chickenFeed", amount: 2, have: 1 },
			{ good: "bread", amount: 1, have: 1 },
		];

		expect(findShortfall(needs)).toBe(
			"You need 2 more wheat, 3 more eggs and 1 more chicken feed to deliver this order.",
		);
	});

	it("is null when the farm holds every good", () => {
		expect(findShortfall([{ good: "wheat", amount: 2, have: 5 }])).toBeNull();
	});
});

describe("nameGood", () => {
	it("uses the singular for one, and the id for a good with no name", () => {
		expect(nameGood("egg", 1)).toBe("egg");
		expect(nameGood("truffle", 2)).toBe("truffle");
	});

	it("names corn and cow feed (#857)", () => {
		expect(nameGood("corn", 2)).toBe("corn");
		expect(nameGood("cowFeed", 1)).toBe("cow feed");
	});

	it("names strawberries and strawberry cake, one and many (#861)", () => {
		expect(nameGood("strawberries", 1)).toBe("strawberry");
		expect(nameGood("strawberries", 3)).toBe("strawberries");
		expect(nameGood("strawberryCake", 1)).toBe("strawberry cake");
		expect(nameGood("strawberryCake", 2)).toBe("strawberry cakes");
	});
});

describe("listNeeds", () => {
	it("counts a crop in the silo and any other good in the barn, as the sim takes them", () => {
		const order = {
			goods: [
				{ good: "wheat", amount: 2 },
				{ good: "egg", amount: 1 },
			],
			coins: 14,
			xp: 4,
		};
		const storage = {
			silo: { goods: { wheat: 3, egg: 9 }, used: 12, capacity: 50 },
			barn: { goods: { wheat: 9 }, used: 9, capacity: 50 },
		};

		expect(listNeeds(order, storage)).toEqual([
			{ good: "wheat", amount: 2, have: 3 },
			{ good: "egg", amount: 1, have: 0 },
		]);
	});
});
